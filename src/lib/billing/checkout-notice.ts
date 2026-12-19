import type { Plan } from "@/lib/usage/types";

/**
 * What /pricing?checkout=success may say. The query string alone proves nothing
 * (anyone can type it), so the thank-you depends on the plan stored in the database.
 */
export type CheckoutNotice = "none" | "thanks" | "confirming";

/**
 * Whether /pricing shows the "you are on Pro" state. Only the plan stored in the database
 * counts; nothing in the URL (such as the old ?already=pro) can turn it on.
 */
export function showsProStatus(plan: Plan | null): boolean {
  return plan === "pro";
}

export function checkoutNotice(opts: { checkout?: string; signedIn: boolean; plan: Plan | null }): CheckoutNotice {
  if (opts.checkout !== "success" || !opts.signedIn) return "none";
  return opts.plan === "pro" ? "thanks" : "confirming";
}

/** The Paddle webhook can lag a few seconds; re-check this many times before giving up. */
export const CONFIRM_CHECKS = 5;
export const CONFIRM_INTERVAL_MS = 3000;

export const CONFIRMING_MESSAGE = "Confirming your payment…";
export const NOT_CONFIRMED_MESSAGE = "Payment not confirmed yet. Refresh in a minute or contact us.";
export const THANKS_MESSAGE = "Thank you, your payment went through. Pro is on for your account.";

export function confirmMessage(checksDone: number): string {
  return checksDone >= CONFIRM_CHECKS ? NOT_CONFIRMED_MESSAGE : CONFIRMING_MESSAGE;
}
