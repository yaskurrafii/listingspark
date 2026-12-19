/**
 * Provider-neutral billing types. Nothing in here knows which payment company
 * we use; see provider.ts (server) and checkout.ts (browser) for the seam.
 */
import type { Plan } from "@/lib/usage/types";

/** One verified webhook, turned into "this user is now Pro / Free". */
export type PlanChange = {
  /** Our Supabase user id, sent to checkout as custom data. Null if missing. */
  userId: string | null;
  /** The provider's subscription id, used to find the user when userId is missing. */
  subscriptionId: string;
  customerId: string | null;
  /** The provider's raw status, stored for support. */
  status: string;
  plan: Plan;
  /** When a cancelled plan stops being Pro (ISO time). Null when it renews or is already Free. */
  proUntil: string | null;
  /** When the provider says the change happened (ISO time). Older events are ignored. */
  occurredAt: string | null;
  eventType: string;
};

export type ParsedWebhook =
  | { kind: "change"; change: PlanChange }
  | { kind: "ignored"; eventType: string }
  | { kind: "invalid"; message: string };

/** What a payment provider must supply on the server. */
export interface WebhookProvider {
  name: string;
  /** Header that carries the signature (lowercase). */
  signatureHeader: string;
  /** Env variable that holds the signing secret, named in logs (never the value). */
  secretEnvName: string;
  /** The signing secret from env, or undefined if not set. */
  secret(): string | undefined;
  verify(rawBody: string, signature: string | null, secret: string, nowMs: number): Promise<boolean>;
  parse(rawBody: string): ParsedWebhook;
}

export interface PlanStore {
  /** Returns false when nothing was updated (unknown user, or an older event than the one stored). */
  applyPlan(change: PlanChange): Promise<boolean>;
}

/** Who is paying, passed to checkout so the webhook can find the user again. */
export type CheckoutCustomer = { userId: string; email: string | null };
