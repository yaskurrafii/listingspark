/**
 * Paddle Billing, server side: webhook signature check and event parsing.
 * Docs: https://developer.paddle.com/webhooks/signature-verification
 *       https://developer.paddle.com/api-reference/subscriptions/overview
 */
import { serverEnv } from "@/lib/env";
import type { Plan } from "@/lib/usage/types";
import type { ParsedWebhook, WebhookProvider } from "./types";

/** Reject signatures older (or further in the future) than this. */
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return toHex(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Paddle-Signature: "ts=1671552777;h1=<hex>". h1 = HMAC-SHA256(secret, `${ts}:${rawBody}`).
 * During secret rotation Paddle sends more than one h1; any match is accepted.
 */
export async function verifyPaddleSignature(
  rawBody: string,
  header: string | null | undefined,
  secret: string | undefined,
  nowMs: number,
): Promise<boolean> {
  if (!secret || !header) return false;
  let ts = "";
  const h1s: string[] = [];
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k === "ts") ts = v;
    else if (k === "h1" && v) h1s.push(v.toLowerCase());
  }
  if (!/^\d+$/.test(ts) || h1s.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(ts)) > SIGNATURE_TOLERANCE_SECONDS) return false;

  const expected = await hmacSha256Hex(secret, `${ts}:${rawBody}`);
  let ok = false;
  for (const h1 of h1s) ok = timingSafeEqual(expected, h1) || ok;
  return ok;
}

/**
 * Paddle subscription status -> plan.
 * past_due keeps Pro while Paddle retries the payment; if every retry fails,
 * Paddle cancels the subscription and we get subscription.canceled.
 */
export function planForPaddleStatus(status: string): Plan {
  return ["active", "trialing", "past_due"].includes(status) ? "pro" : "free";
}

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.created",
  "subscription.activated",
  "subscription.updated",
  "subscription.canceled",
  "subscription.past_due",
  "subscription.paused",
  "subscription.resumed",
  "subscription.trialing",
]);

type PaddleSubscription = {
  id?: unknown;
  status?: unknown;
  customer_id?: unknown;
  custom_data?: { user_id?: unknown } | null;
  current_billing_period?: { starts_at?: unknown; ends_at?: unknown } | null;
  scheduled_change?: { action?: unknown; effective_at?: unknown } | null;
};

type PaddleNotification = { event_id?: unknown; event_type?: unknown; occurred_at?: unknown; data?: PaddleSubscription };

function isoOrNull(v: unknown): string | null {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function parsePaddleEvent(rawBody: string): ParsedWebhook {
  let event: PaddleNotification;
  try {
    event = JSON.parse(rawBody) as PaddleNotification;
  } catch {
    return { kind: "invalid", message: "Invalid JSON" };
  }
  // Every Paddle notification is a JSON object with an event_type; anything else is malformed.
  if (!event || typeof event !== "object" || Array.isArray(event) || typeof event.event_type !== "string" || !event.event_type) {
    return { kind: "invalid", message: "Missing event_type" };
  }
  const eventType = event.event_type;
  if (!SUBSCRIPTION_EVENTS.has(eventType)) return { kind: "ignored", eventType };

  const sub = event.data ?? {};
  const subscriptionId = typeof sub.id === "string" ? sub.id : "";
  const status = typeof sub.status === "string" ? sub.status : "";
  if (!subscriptionId || !status) return { kind: "invalid", message: "Missing subscription id or status" };

  const plan = planForPaddleStatus(status);
  // A scheduled cancel keeps the subscription active until the paid period ends,
  // then Paddle sends subscription.canceled. Record that end date for support.
  const cancelScheduled = sub.scheduled_change?.action === "cancel";
  const proUntil =
    plan === "pro" && cancelScheduled
      ? (isoOrNull(sub.current_billing_period?.ends_at) ?? isoOrNull(sub.scheduled_change?.effective_at))
      : null;
  const rawUserId = sub.custom_data?.user_id;

  return {
    kind: "change",
    change: {
      userId: typeof rawUserId === "string" && rawUserId ? rawUserId : null,
      subscriptionId,
      customerId: typeof sub.customer_id === "string" ? sub.customer_id : null,
      status,
      plan,
      proUntil,
      occurredAt: isoOrNull(event.occurred_at),
      eventType,
    },
  };
}

export const paddleWebhook: WebhookProvider = {
  name: "Paddle",
  signatureHeader: "paddle-signature",
  secretEnvName: "PADDLE_WEBHOOK_SECRET",
  secret: () => serverEnv.paddleWebhookSecret(),
  verify: verifyPaddleSignature,
  parse: parsePaddleEvent,
};
