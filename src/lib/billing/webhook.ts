import type { Plan } from "@/lib/usage/types";
import { verifyLemonSignature } from "./signature";

export type PlanUpdate = {
  userId: string | null;
  subscriptionId: string;
  customerId: string | null;
  status: string;
  plan: Plan;
  eventName: string;
};

export interface PlanStore {
  /** Returns false if no user matched (unknown user / subscription). */
  applyPlan(update: PlanUpdate): Promise<boolean>;
}

const HANDLED_EVENTS = new Set([
  "subscription_created",
  "subscription_updated",
  "subscription_cancelled",
  "subscription_expired",
  "subscription_resumed",
  "subscription_paused",
  "subscription_unpaused",
]);

/**
 * Lemon Squeezy subscription status -> plan.
 * "cancelled" keeps Pro: the user paid until the period ends, and
 * Lemon Squeezy sends subscription_expired when access should stop.
 */
export function planForStatus(status: string): Plan {
  return ["active", "on_trial", "past_due", "cancelled"].includes(status) ? "pro" : "free";
}

type LemonEvent = {
  meta?: { event_name?: string; custom_data?: { user_id?: unknown } | null };
  data?: { id?: unknown; type?: string; attributes?: { status?: unknown; customer_id?: unknown } };
};

export type WebhookResult = { status: number; body: { ok: boolean; message: string } };

export async function handleLemonWebhook(
  rawBody: string,
  signature: string | null,
  deps: { secret: string | undefined; plans: PlanStore },
): Promise<WebhookResult> {
  if (!deps.secret) return { status: 500, body: { ok: false, message: "Webhook secret not configured" } };
  if (!(await verifyLemonSignature(rawBody, signature, deps.secret))) {
    return { status: 401, body: { ok: false, message: "Invalid signature" } };
  }

  let event: LemonEvent;
  try {
    event = JSON.parse(rawBody) as LemonEvent;
  } catch {
    return { status: 400, body: { ok: false, message: "Invalid JSON" } };
  }

  const eventName = event.meta?.event_name ?? "";
  if (!HANDLED_EVENTS.has(eventName)) {
    return { status: 200, body: { ok: true, message: `Ignored ${eventName || "unknown"} event` } };
  }

  const subscriptionId = event.data?.id != null ? String(event.data.id) : "";
  const status = typeof event.data?.attributes?.status === "string" ? event.data.attributes.status : "";
  if (!subscriptionId || !status) {
    return { status: 400, body: { ok: false, message: "Missing subscription id or status" } };
  }
  const rawUserId = event.meta?.custom_data?.user_id;
  const customerId = event.data?.attributes?.customer_id;

  const update: PlanUpdate = {
    userId: typeof rawUserId === "string" && rawUserId ? rawUserId : null,
    subscriptionId,
    customerId: customerId != null ? String(customerId) : null,
    status,
    plan: planForStatus(status),
    eventName,
  };
  const matched = await deps.plans.applyPlan(update);
  if (!matched) {
    // 200 so Lemon Squeezy doesn't retry forever for a user we don't have.
    return { status: 200, body: { ok: false, message: "No matching user" } };
  }
  return { status: 200, body: { ok: true, message: `Plan set to ${update.plan}` } };
}
