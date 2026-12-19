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
  /**
   * Null when Supabase is not configured. `createUser` false = send only to an address that
   * already has an account (Supabase returns an error for an unknown address).
   */
  sendOtp:
    | ((
        email: string,
        redirectTo: string,
        createUser: boolean,
      ) => Promise<{ error: { status?: number; message: string } | null }>)
    | null;
  /** Keyed hash (HMAC) so raw emails / IPs are never stored. */
  hash: (value: string) => Promise<string>;
  /**
   * Null = no limiter available (logged by the caller). Throwing = fail open with a log.
   * ipHash null = count the email only. `sharedIp` = the client IP is unknown (no trusted
   * source), so ipHash is one bucket shared by every such request and the caller should
   * use SHARED_IP_LIMIT for it.
   */
  limiter: ((emailHash: string, ipHash: string | null, sharedIp: boolean) => Promise<LimitOutcome>) | null;
  /** Null = CAPTCHA off. Otherwise must return true for the request to continue. */
  verifyCaptcha: ((token: string | null, ip: string | null) => Promise<boolean>) | null;
  /**
   * Counts one request against a one-hour bucket (`keyHash`) capped at `limit`. Returns
   * false, and stores nothing, when the bucket is already full. Null = no global cap.
   */
  globalCounter?: ((keyHash: string, limit: number) => Promise<boolean>) | null;
  /** Global cap per hour across all login emails (default GLOBAL_LOGIN_LIMIT). */
  globalLimit?: number;
  /**
   * True in production off Cloudflare Workers: a request with no trustworthy client IP is
   * refused unless Turnstile is on, so the app never sends without any per-sender limit.
   */
  requireCaptchaWhenIpUnknown?: boolean;
  log?: (message: string) => void;
};

/** Default global cap per hour for login emails (LOGIN_GLOBAL_LIMIT_PER_HOUR overrides it). */
export const GLOBAL_LOGIN_LIMIT = 500;
const GLOBAL_KEY = "global:login";
const GLOBAL_WARN_KEY = "global:login:warn";

const lastLogged = new Map<string, number>();

/** Logs a message at most once per minute per key, so an attack cannot flood the log. */
function logThrottled(log: ((message: string) => void) | undefined, key: string, message: string): void {
  if (!log) return;
  const now = Date.now();
  const last = lastLogged.get(key);
  if (last !== undefined && now - last < 60_000) return;
  lastLogged.set(key, now);
  log(message);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Per-hour cap for the shared bucket used when the client IP is unknown. */
export const SHARED_IP_LIMIT = 60;
const SHARED_IP_KEY = "ip:shared";

let sharedIpWarned = false;

/** Logs once per server process that the client IP is unknown, so a missing proxy setting is noticed. */
export function warnSharedIpOnce(log: ((message: string) => void) | undefined): void {
  if (sharedIpWarned || !log) return;
  sharedIpWarned = true;
  log(
    "client IP unknown (not on Cloudflare and TRUSTED_PROXY_IP_HEADER is unset): login uses a shared IP bucket plus the per-email limit",
  );
}

/** Test helper. */
export function resetSharedIpWarning(): void {
  sharedIpWarned = false;
  lastLogged.clear();
}
const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/**
 * Key for the per-address limit only (the email is still sent to the address as typed).
 * Folds the variants that reach the same inbox: case, spaces, a "+tag", a trailing dot
 * on the domain, and dots in a Gmail name.
 */
export function limitEmailKey(raw: string): string {
  const email = normalizeEmail(raw);
  const at = email.lastIndexOf("@");
  if (at <= 0) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1).replace(/\.+$/, "");
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  if (GMAIL_DOMAINS.has(domain)) {
    domain = "gmail.com";
    local = local.replace(/\./g, "");
  }
  return `${local}@${domain}`;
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

  const sharedIp = !input.ip;
  if (sharedIp && deps.requireCaptchaWhenIpUnknown && !deps.verifyCaptcha) {
    // Production off Cloudflare with no trusted client IP and no Turnstile: there is no
    // per-sender limit at all, so refuse rather than send without bound (audit v4 D1).
    logThrottled(
      deps.log,
      "no-ip-no-captcha",
      "login refused: client IP unknown in production and Turnstile is off. Set TRUSTED_PROXY_IP_HEADER, or set NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.",
    );
    return { status: "error", message: LOGIN_MESSAGES.notConfigured };
  }

  // false = only addresses that already have an account get an email (no new sign-ups).
  let createUser = true;
  if (deps.limiter) {
    try {
      const emailHash = await deps.hash(`email:${limitEmailKey(email)}`);
      if (sharedIp) warnSharedIpOnce(deps.log);
      const ipHash = await deps.hash(input.ip ? `ip:${input.ip}` : SHARED_IP_KEY);
      let outcome = await deps.limiter(emailHash, ipHash, sharedIp);
      if (outcome === "ip" && sharedIp) {
        // A full shared bucket must not lock everyone out (audit v3 C1), nor allow unlimited
        // sends (audit v4 D1). With Turnstile on, every request has already passed it, so the
        // per-address limit is enough. Without Turnstile (dev/local only, production refuses
        // above), existing accounts can still sign in but no new address gets an email until
        // the window resets. The blocked call above stored nothing, so count it now.
        logThrottled(
          deps.log,
          "shared-full",
          deps.verifyCaptcha
            ? "shared login bucket is full (client IP unknown): Turnstile plus the per-email limit only"
            : "shared login bucket is full (client IP unknown, Turnstile off): only existing accounts get emails",
        );
        outcome = await deps.limiter(emailHash, null, sharedIp);
        if (!deps.verifyCaptcha) createUser = false;
      }
      if (outcome !== "ok") return { status: "error", message: LOGIN_MESSAGES.tooMany };

      if (deps.globalCounter) {
        const limit = deps.globalLimit ?? GLOBAL_LOGIN_LIMIT;
        if (!(await deps.globalCounter(await deps.hash(GLOBAL_KEY), limit))) {
          // Over the global cap: keep sign-in working for existing accounts only.
          logThrottled(deps.log, "global-full", `global login cap reached (${limit} per hour): only existing accounts get emails`);
          createUser = false;
        } else if (!(await deps.globalCounter(await deps.hash(GLOBAL_WARN_KEY), Math.ceil(limit * 0.8)))) {
          logThrottled(deps.log, "global-warn", `global login cap at 80% (${limit} per hour): possible attack`);
        }
      }
    } catch (err) {
      // Fail open: Supabase Auth still applies its own project-wide email limit.
      deps.log?.(`login rate limit unavailable, allowing request: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  const redirectTo = `${input.origin}/auth/callback?next=${encodeURIComponent(input.next)}`;
  // Both kinds of address take the same path here (one Supabase call), so the answer and the
  // timing do not reveal whether an account exists.
  const { error } = await deps.sendOtp(email, redirectTo, createUser);
  const sent: LoginState = { status: "sent", message: `Check ${email} for your sign-in link. It may take a minute.` };
  if (error && !createUser && isSignupRefused(error)) {
    // New address while sign-ups are paused (shared or global cap full): no email is sent, but
    // the reply matches a real send so it cannot be used to test which addresses have an
    // account (audit v5 E2).
    logThrottled(deps.log, "signup-paused", "login email not sent: new address while sign-ups are paused (cap full)");
    return sent;
  }
  if (error) {
    const busy = error.status === 429 || /rate limit/i.test(error.message);
    return { status: "error", message: busy ? LOGIN_MESSAGES.tooMany : LOGIN_MESSAGES.sendFailed };
  }
  return sent;
}

/** Supabase's answer to shouldCreateUser: false for an address with no account. */
function isSignupRefused(error: { status?: number; message: string }): boolean {
  return error.status === 422 || /signups? not allowed/i.test(error.message);
}

export type IpSource = {
  /** Running on Cloudflare Workers, where cf-connecting-ip is set by Cloudflare. */
  onCloudflare: boolean;
  /**
   * Header set by a trusted reverse proxy in front of the app (TRUSTED_PROXY_IP_HEADER),
   * e.g. "x-real-ip" or "x-forwarded-for". Unset = no forwarding header is trusted.
   */
  trustedHeader?: string | null;
};

const IP_SHAPE = /^[0-9A-Fa-f:.]{2,45}$/;

/** True inside the Cloudflare Workers runtime. */
export function isCloudflareWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/**
 * Client IP from a source that cannot be forged by the client, or null.
 * Any client can send x-forwarded-for, x-real-ip or even cf-connecting-ip, so they are only
 * read on Cloudflare (cf-connecting-ip) or when a trusted proxy is configured. For
 * x-forwarded-for the right-most entry is used: that is the one the trusted proxy appended.
 */
export function clientIp(headers: Headers, source: IpSource): string | null {
  let value: string | undefined;
  if (source.onCloudflare) {
    value = headers.get("cf-connecting-ip") ?? undefined;
  } else if (source.trustedHeader) {
    const raw = headers.get(source.trustedHeader) ?? undefined;
    value = source.trustedHeader === "x-forwarded-for" ? raw?.split(",").at(-1) : raw;
  }
  const ip = value?.trim();
  return ip && IP_SHAPE.test(ip) ? normalizeIp(ip) : null;
}

/** One spelling per address: "::FFFF:7.7.7.1", "07.7.7.1" and "7.7.7.1" give the same key. */
export function normalizeIp(ip: string): string {
  let v = ip.toLowerCase();
  if (v.startsWith("::ffff:") && v.includes(".")) v = v.slice(7);
  const quad = v.split(".");
  if (quad.length === 4 && quad.every((p) => /^\d{1,3}$/.test(p))) return quad.map((p) => String(Number(p))).join(".");
  return v;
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
