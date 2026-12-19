import type { EmailOtpType } from "@supabase/supabase-js";

// Helpers for the token_hash sign-in link. Opening the link must not sign anyone in:
// an attacker could send a victim a link for the attacker's own account (login CSRF).
// The link only shows a confirmation page; the OTP is verified on a same-origin POST.

const OTP_TYPES: readonly EmailOtpType[] = ["magiclink", "email", "signup", "invite", "recovery", "email_change"];
const TOKEN_HASH = /^[A-Za-z0-9_\-.]{8,512}$/;

export function parseOtpType(value: unknown): EmailOtpType | null {
  return typeof value === "string" && (OTP_TYPES as readonly string[]).includes(value) ? (value as EmailOtpType) : null;
}

export function parseTokenHash(value: unknown): string | null {
  return typeof value === "string" && TOKEN_HASH.test(value) ? value : null;
}

/**
 * True only for a POST sent by one of our own pages.
 * Sec-Fetch-Site (sent by all current browsers) must be "same-origin". Without it,
 * the Origin header must equal our origin. A request with neither is refused.
 */
export function isSameOriginPost(headers: Headers, expectedOrigin: string): boolean {
  const site = headers.get("sec-fetch-site");
  if (site !== null) return site === "same-origin";
  const origin = headers.get("origin");
  if (!origin || origin === "null") return false;
  return origin === expectedOrigin;
}
