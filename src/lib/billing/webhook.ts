import type { PlanStore, WebhookProvider } from "./types";

export type WebhookResult = { status: number; body: { ok: boolean; message: string } };

/** Provider-neutral: verify, parse, then update the user's plan. */
export async function handleBillingWebhook(
  rawBody: string,
  headers: Headers,
  deps: { provider: WebhookProvider; secret: string | undefined; plans: PlanStore; nowMs?: number },
): Promise<WebhookResult> {
  const { provider } = deps;
  if (!deps.secret) return { status: 500, body: { ok: false, message: "Webhook secret not configured" } };
  const signature = headers.get(provider.signatureHeader);
  if (!(await provider.verify(rawBody, signature, deps.secret, deps.nowMs ?? Date.now()))) {
    return { status: 401, body: { ok: false, message: "Invalid signature" } };
  }

  const parsed = provider.parse(rawBody);
  if (parsed.kind === "invalid") return { status: 400, body: { ok: false, message: parsed.message } };
  if (parsed.kind === "ignored") return { status: 200, body: { ok: true, message: `Ignored ${parsed.eventType} event` } };

  const updated = await deps.plans.applyPlan(parsed.change);
  if (!updated) {
    // 200 so the provider doesn't retry forever for a user we don't have.
    return { status: 200, body: { ok: false, message: "No matching user, or an older event" } };
  }
  return { status: 200, body: { ok: true, message: `Plan set to ${parsed.change.plan}` } };
}
