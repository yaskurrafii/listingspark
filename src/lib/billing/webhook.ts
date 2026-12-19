import type { PlanStore, WebhookProvider } from "./types";

export type WebhookResult = { status: number; body: { ok: boolean; message: string } };

/**
 * Provider-neutral: verify, parse, then update the user's plan.
 * 401 = no, bad or stale signature; 400 = malformed body; 500 = our setup is missing (the provider retries later).
 */
export async function handleBillingWebhook(
  rawBody: string,
  headers: Headers,
  deps: { provider: WebhookProvider; secret: string | undefined; plans: PlanStore | null; nowMs?: number },
): Promise<WebhookResult> {
  const { provider } = deps;
  const signature = headers.get(provider.signatureHeader);
  if (!signature) return { status: 401, body: { ok: false, message: "Missing signature" } };
  if (!deps.secret) {
    // Name the env variable, never its value.
    console.error(`${provider.name} webhook: ${provider.secretEnvName} is not set, so the event cannot be verified.`);
    return { status: 500, body: { ok: false, message: "Webhook secret not configured" } };
  }
  if (!(await provider.verify(rawBody, signature, deps.secret, deps.nowMs ?? Date.now()))) {
    return { status: 401, body: { ok: false, message: "Invalid signature" } };
  }

  const parsed = provider.parse(rawBody);
  if (parsed.kind === "invalid") return { status: 400, body: { ok: false, message: parsed.message } };
  if (parsed.kind === "ignored") return { status: 200, body: { ok: true, message: `Ignored ${parsed.eventType} event` } };

  if (!deps.plans) {
    console.error(`${provider.name} webhook: the database is not configured, so the plan cannot be updated.`);
    return { status: 500, body: { ok: false, message: "Database not configured" } };
  }
  const updated = await deps.plans.applyPlan(parsed.change);
  if (!updated) {
    // 200 so the provider doesn't retry forever for a user we don't have.
    return { status: 200, body: { ok: false, message: "No matching user, or an older event" } };
  }
  return { status: 200, body: { ok: true, message: `Plan set to ${parsed.change.plan}` } };
}
