// Cloudflare Turnstile (optional CAPTCHA on the sign-in form).
// On only when BOTH NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY are set.

export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js";
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type TurnstileConfig = { siteKey: string; secretKey: string } | null;

export function turnstileConfig(siteKey: string | undefined, secretKey: string | undefined): TurnstileConfig {
  return siteKey && secretKey ? { siteKey, secretKey } : null;
}

/** Fails closed: a missing token, a network error or a non-success answer all return false. */
export async function verifyTurnstile(
  secretKey: string,
  token: string | null,
  ip: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  const body = new URLSearchParams({ secret: secretKey, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetchImpl(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: unknown };
    return data.success === true;
  } catch {
    return false;
  }
}
