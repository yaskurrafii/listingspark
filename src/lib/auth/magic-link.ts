// Core of the magic-link sign-in, kept free of Next/Supabase imports so it can be unit tested.

export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

/** 'ok' = attempt recorded, 'email' / 'ip' = that limit is used up. */
export type LimitOutcome = "ok" | "email" | "ip";

export const LOGIN_MESSAGES = {
  invalidEmail: "Please enter a valid email address.",
  notConfigured: "Sign-in is not set up yet on this server. Please try again later.",
  tooMany: "Too many sign-in tries. Please wait a bit and try again.",
  captcha: "Please complete the security check and try again.",
  sendFailed: "We couldn't send the sign-in email. Please try again.",
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;

export type MagicLinkInput = {
  email: string;
  /** Already passed through safeNext. */
  next: string;
  /** Public origin for the redirect link, or null when none can be trusted. */
  origin: string | null;
  ip: string | null;
  captchaToken: string | null;
};

export type MagicLinkDeps = {
  /** Null when Supabase is not configured. */
  sendOtp:
    | ((email: string, redirectTo: string) => Promise<{ error: { status?: number; message: string } | null }>)
    | null;
  /** Keyed hash (HMAC) so raw emails / IPs are never stored. */
  hash: (value: string) => Promise<string>;
  /** Null = no limiter available (logged by the caller). Throwing = fail open with a log. */
  limiter: ((emailHash: string, ipHash: string | null) => Promise<LimitOutcome>) | null;
  /** Null = CAPTCHA off. Otherwise must return true for the request to continue. */
  verifyCaptcha: ((token: string | null, ip: string | null) => Promise<boolean>) | null;
  log?: (message: string) => void;
};

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export async function requestMagicLink(input: MagicLinkInput, deps: MagicLinkDeps): Promise<LoginState> {
  const email = input.email.trim();
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL.test(email)) {
    return { status: "error", message: LOGIN_MESSAGES.invalidEmail };
  }
  if (!deps.sendOtp || !input.origin) return { status: "error", message: LOGIN_MESSAGES.notConfigured };

  if (deps.verifyCaptcha && !(await deps.verifyCaptcha(input.captchaToken, input.ip))) {
    return { status: "error", message: LOGIN_MESSAGES.captcha };
  }

  if (deps.limiter) {
    try {
      const emailHash = await deps.hash(`email:${normalizeEmail(email)}`);
      const ipHash = input.ip ? await deps.hash(`ip:${input.ip}`) : null;
      const outcome = await deps.limiter(emailHash, ipHash);
      if (outcome !== "ok") return { status: "error", message: LOGIN_MESSAGES.tooMany };
    } catch (err) {
      // Fail open: Supabase Auth still applies its own project-wide email limit.
      deps.log?.(`login rate limit unavailable, allowing request: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const redirectTo = `${input.origin}/auth/callback?next=${encodeURIComponent(input.next)}`;
  const { error } = await deps.sendOtp(email, redirectTo);
  if (error) {
    const busy = error.status === 429 || /rate limit/i.test(error.message);
    return { status: "error", message: busy ? LOGIN_MESSAGES.tooMany : LOGIN_MESSAGES.sendFailed };
  }
  return { status: "sent", message: `Check ${email} for your sign-in link. It may take a minute.` };
}

/** Best-effort client IP. cf-connecting-ip is set by Cloudflare and cannot be forged through it. */
export function clientIp(headers: Headers): string | null {
  const direct = headers.get("cf-connecting-ip") ?? headers.get("x-real-ip");
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0];
  const ip = (direct ?? forwarded)?.trim();
  return ip && ip.length <= 64 ? ip : null;
}

/** HMAC-SHA256 (hex) with Web Crypto, so it runs on Node and Cloudflare Workers. */
export async function hmacHex(secret: string, value: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, "0")).join("");
}
