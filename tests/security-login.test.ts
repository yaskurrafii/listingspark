import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOGIN_MESSAGES,
  clientIp,
  isCloudflareWorkers,
  limitEmailKey,
  normalizeIp,
  resetSharedIpWarning,
  hmacHex,
  requestMagicLink,
  type MagicLinkDeps,
  type MagicLinkInput,
} from "@/lib/auth/magic-link";
import { turnstileConfig, verifyTurnstile } from "@/lib/auth/turnstile";
import { siteOrigin } from "@/lib/site-url";

vi.mock("@/app/login/actions", () => ({ sendMagicLink: vi.fn() }));

const input = (over: Partial<MagicLinkInput> = {}): MagicLinkInput => ({
  email: "Seller@Example.com",
  next: "/pricing",
  origin: "https://listingspark.test",
  ip: "203.0.113.7",
  captchaToken: null,
  ...over,
});

function deps(over: Partial<MagicLinkDeps> = {}) {
  const sendOtp = vi.fn(async (_email: string, _redirectTo: string, _createUser: boolean) => ({ error: null }));
  const limiter = vi.fn(async (_emailHash: string, _ipHash: string | null, _sharedIp: boolean) => "ok" as const);
  return {
    sendOtp,
    limiter,
    d: { sendOtp, limiter, hash: (v: string) => hmacHex("test-secret", v), verifyCaptcha: null, ...over } as MagicLinkDeps,
  };
}

describe("magic-link rate limit (audit #4)", () => {
  it("sends the email when under the limit, with hashed keys only", async () => {
    const { d, sendOtp, limiter } = deps();
    const res = await requestMagicLink(input(), d);
    expect(res.status).toBe("sent");
    expect(sendOtp).toHaveBeenCalledWith(
      "Seller@Example.com",
      "https://listingspark.test/auth/callback?next=%2Fpricing",
      true,
    );
    const [emailHash, ipHash] = limiter.mock.calls[0] as unknown as [string, string];
    expect(emailHash).toMatch(/^[0-9a-f]{64}$/);
    expect(ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(emailHash).not.toContain("seller");
    // Same email in another case gives the same key, so casing cannot dodge the limit.
    expect(emailHash).toBe(await hmacHex("test-secret", "email:seller@example.com"));
  });

  it.each(["email", "ip"] as const)("blocks with a friendly message when the %s limit is hit", async (which) => {
    const { d, sendOtp } = deps({ limiter: async () => which });
    const res = await requestMagicLink(input(), d);
    expect(res).toEqual({ status: "error", message: LOGIN_MESSAGES.tooMany });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("puts requests with an unknown IP in one shared bucket (audit v2 B4)", async () => {
    const { d, limiter } = deps();
    await requestMagicLink(input({ ip: null }), d);
    expect(limiter.mock.calls[0][1]).toBe(await hmacHex("test-secret", "ip:shared"));
    expect(limiter.mock.calls[0][2]).toBe(true);
  });

  it("uses a per-IP bucket when the IP is known", async () => {
    const { d, limiter } = deps();
    await requestMagicLink(input(), d);
    expect(limiter.mock.calls[0][1]).toBe(await hmacHex("test-secret", "ip:203.0.113.7"));
    expect(limiter.mock.calls[0][2]).toBe(false);
  });

  it("fails open (and logs) if the limiter errors, e.g. migration not applied yet", async () => {
    const log = vi.fn();
    const { d, sendOtp } = deps({
      limiter: async () => {
        throw new Error("function consume_login_attempt does not exist");
      },
      log,
    });
    expect((await requestMagicLink(input(), d)).status).toBe("sent");
    expect(sendOtp).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain("rate limit unavailable");
  });

  it("maps a Supabase 429 to the same friendly message", async () => {
    const { d } = deps({ sendOtp: async () => ({ error: { status: 429, message: "Email rate limit exceeded" } }) });
    expect(await requestMagicLink(input(), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.tooMany });
  });

  it("rejects bad or overlong emails before touching the limiter", async () => {
    const { d, limiter } = deps();
    for (const email of ["nope", "a@b", `${"a".repeat(250)}@x.com`]) {
      expect((await requestMagicLink(input({ email }), d)).message).toBe(LOGIN_MESSAGES.invalidEmail);
    }
    expect(limiter).not.toHaveBeenCalled();
  });

  it("refuses to send when no trusted origin is known (audit #7)", async () => {
    const { d, sendOtp } = deps();
    expect((await requestMagicLink(input({ origin: null }), d)).message).toBe(LOGIN_MESSAGES.notConfigured);
    expect(sendOtp).not.toHaveBeenCalled();
  });
});

describe("Turnstile (audit #4)", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is on only when both keys are set", () => {
    expect(turnstileConfig(undefined, undefined)).toBeNull();
    expect(turnstileConfig("site", undefined)).toBeNull();
    expect(turnstileConfig(undefined, "secret")).toBeNull();
    expect(turnstileConfig("site", "secret")).toEqual({ siteKey: "site", secretKey: "secret" });
  });

  it("when on, a failed check stops the request before the limiter and the email", async () => {
    const { d, sendOtp, limiter } = deps({ verifyCaptcha: async () => false });
    expect(await requestMagicLink(input(), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.captcha });
    expect(limiter).not.toHaveBeenCalled();
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("when on, a passed check continues", async () => {
    const verifyCaptcha = vi.fn(async () => true);
    const { d } = deps({ verifyCaptcha });
    expect((await requestMagicLink(input({ captchaToken: "tok" }), d)).status).toBe("sent");
    expect(verifyCaptcha).toHaveBeenCalledWith("tok", "203.0.113.7");
  });

  it("verifies the token with Cloudflare and fails closed", async () => {
    const ok = vi.fn(async () => new Response(JSON.stringify({ success: true })));
    expect(await verifyTurnstile("secret", "tok", "1.2.3.4", ok as unknown as typeof fetch)).toBe(true);
    const [url, init] = ok.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const body = init.body as URLSearchParams;
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("1.2.3.4");

    const no = async () => new Response(JSON.stringify({ success: false }));
    const down = async () => {
      throw new TypeError("fetch failed");
    };
    const http500 = async () => new Response("oops", { status: 500 });
    expect(await verifyTurnstile("secret", "tok", null, no as unknown as typeof fetch)).toBe(false);
    expect(await verifyTurnstile("secret", "tok", null, down as unknown as typeof fetch)).toBe(false);
    expect(await verifyTurnstile("secret", "tok", null, http500 as unknown as typeof fetch)).toBe(false);
    expect(await verifyTurnstile("secret", null, null, ok as unknown as typeof fetch)).toBe(false);
  });
});

describe("clientIp (audit v2 B4)", () => {
  const spoofed = { "cf-connecting-ip": "1.1.1.1", "x-real-ip": "2.2.2.2", "x-forwarded-for": "3.3.3.3, 10.0.0.9" };

  it("ignores every forwarding header when no trusted source is configured", () => {
    expect(clientIp(new Headers(spoofed), { onCloudflare: false })).toBeNull();
    expect(clientIp(new Headers(spoofed), { onCloudflare: false, trustedHeader: null })).toBeNull();
  });

  it("on Cloudflare reads only cf-connecting-ip", () => {
    expect(clientIp(new Headers(spoofed), { onCloudflare: true })).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-real-ip": "2.2.2.2" }), { onCloudflare: true })).toBeNull();
  });

  it("reads only the configured trusted proxy header", () => {
    expect(clientIp(new Headers(spoofed), { onCloudflare: false, trustedHeader: "x-real-ip" })).toBe("2.2.2.2");
    expect(clientIp(new Headers({ "x-forwarded-for": "9.9.9.9" }), { onCloudflare: false, trustedHeader: "x-real-ip" })).toBeNull();
  });

  it("takes the right-most x-forwarded-for entry (the one the trusted proxy added)", () => {
    expect(clientIp(new Headers(spoofed), { onCloudflare: false, trustedHeader: "x-forwarded-for" })).toBe("10.0.0.9");
  });

  it("rejects values that are not IP-shaped", () => {
    const src = { onCloudflare: false, trustedHeader: "x-real-ip" };
    expect(clientIp(new Headers({ "x-real-ip": "evil<script>" }), src)).toBeNull();
    expect(clientIp(new Headers({ "x-real-ip": "2001:db8::1" }), src)).toBe("2001:db8::1");
  });

  it("is not Cloudflare under Node", () => {
    expect(isCloudflareWorkers()).toBe(false);
  });

  it("gives one key per address however it is written (audit v3 C2)", () => {
    const src = { onCloudflare: false, trustedHeader: "x-real-ip" };
    expect(clientIp(new Headers({ "x-real-ip": "::FFFF:7.7.7.1" }), src)).toBe("7.7.7.1");
    expect(normalizeIp("007.07.7.01")).toBe("7.7.7.1");
    expect(normalizeIp("2001:DB8::1")).toBe("2001:db8::1");
    expect(normalizeIp("::ffff:abcd")).toBe("::ffff:abcd");
  });
});

describe("shared unknown-IP bucket (audit v3 C1)", () => {
  afterEach(() => resetSharedIpWarning());

  it("a full shared bucket falls back to the per-email limit instead of rejecting", async () => {
    const log = vi.fn();
    const limiter = vi.fn(async (_e: string, ipHash: string | null, _s: boolean) => (ipHash ? "ip" : "ok") as "ip" | "ok");
    const { d, sendOtp } = deps({ limiter, log });
    expect((await requestMagicLink(input({ ip: null }), d)).status).toBe("sent");
    expect(sendOtp).toHaveBeenCalledOnce();
    expect(limiter).toHaveBeenCalledTimes(2);
    expect(limiter.mock.calls[1][1]).toBeNull();
    // Turnstile off: only existing accounts (no new sign-ups) while the bucket is full.
    expect(sendOtp.mock.calls[0][2]).toBe(false);
    expect(log.mock.calls.some(([m]) => String(m).includes("shared login bucket is full"))).toBe(true);
  });

  it("the fallback still applies the per-email limit", async () => {
    const limiter = vi.fn(async (_e: string, ipHash: string | null, _s: boolean) => (ipHash ? "ip" : "email") as "ip" | "email");
    const { d, sendOtp } = deps({ limiter });
    expect(await requestMagicLink(input({ ip: null }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.tooMany });
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("a known IP over its own limit is still blocked (Cloudflare path unchanged)", async () => {
    const limiter = vi.fn(async (_e: string, _ip: string | null, _s: boolean) => "ip" as const);
    const { d, sendOtp } = deps({ limiter });
    expect(await requestMagicLink(input({ ip: "1.1.1.1" }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.tooMany });
    expect(limiter).toHaveBeenCalledOnce();
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("with Turnstile on, a failed check stops shared-mode requests before the limiter", async () => {
    const { d, sendOtp, limiter } = deps({ verifyCaptcha: async () => false });
    expect(await requestMagicLink(input({ ip: null }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.captcha });
    expect(limiter).not.toHaveBeenCalled();
    expect(sendOtp).not.toHaveBeenCalled();
  });

  it("warns once per process when the client IP is unknown, never when it is known", async () => {
    const log = vi.fn();
    const { d } = deps({ log });
    await requestMagicLink(input(), d);
    expect(log).not.toHaveBeenCalled();
    await requestMagicLink(input({ ip: null }), d);
    await requestMagicLink(input({ ip: null }), d);
    const warnings = log.mock.calls.filter(([m]) => String(m).includes("TRUSTED_PROXY_IP_HEADER is unset"));
    expect(warnings).toHaveLength(1);
  });
});

describe("no overall limit without IP and Turnstile (audit v4 D1)", () => {
  afterEach(() => resetSharedIpWarning());

  const shared = (ipHash: string | null) => (ipHash ? "ip" : "ok") as "ip" | "ok";
  /** Behaves like Supabase: with createUser false, an unknown address is an error. */
  const supabaseLike = (existing: string[]) =>
    vi.fn(async (email: string, _r: string, createUser: boolean) =>
      createUser || existing.includes(email.toLowerCase())
        ? { error: null }
        : { error: { status: 422, message: "Signups not allowed for otp" } },
    );

  describe("(a) production off Cloudflare", () => {
    it("refuses with a clear error and a log when the IP is unknown and Turnstile is off", async () => {
      const log = vi.fn();
      const { d, sendOtp, limiter } = deps({ requireCaptchaWhenIpUnknown: true, log });
      expect(await requestMagicLink(input({ ip: null }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.notConfigured });
      expect(sendOtp).not.toHaveBeenCalled();
      expect(limiter).not.toHaveBeenCalled();
      expect(log.mock.calls.some(([m]) => String(m).includes("Turnstile is off"))).toBe(true);
    });

    it("sends when Turnstile is on and passes", async () => {
      const { d, sendOtp } = deps({ requireCaptchaWhenIpUnknown: true, verifyCaptcha: async () => true });
      expect((await requestMagicLink(input({ ip: null, captchaToken: "tok" }), d)).status).toBe("sent");
      expect(sendOtp).toHaveBeenCalledOnce();
    });

    it("sends when the client IP is known (per-IP limit applies), even with Turnstile off", async () => {
      const { d, sendOtp } = deps({ requireCaptchaWhenIpUnknown: true });
      expect((await requestMagicLink(input(), d)).status).toBe("sent");
      expect(sendOtp).toHaveBeenCalledOnce();
    });

    it("is not enforced outside that mode (dev, local, Cloudflare)", async () => {
      const { d } = deps({ requireCaptchaWhenIpUnknown: false });
      expect((await requestMagicLink(input({ ip: null }), d)).status).toBe("sent");
    });
  });

  describe("(b) shared bucket full", () => {
    it("with Turnstile on, a passing check still lets new addresses sign up", async () => {
      const verifyCaptcha = vi.fn(async () => true);
      const { d, sendOtp } = deps({ limiter: async (_e, ip) => shared(ip), verifyCaptcha });
      expect((await requestMagicLink(input({ ip: null, captchaToken: "tok" }), d)).status).toBe("sent");
      expect(verifyCaptcha).toHaveBeenCalledOnce();
      expect(sendOtp.mock.calls[0][2]).toBe(true);
    });

    it("with Turnstile on, a failing check is refused", async () => {
      const { d, sendOtp } = deps({ limiter: async (_e, ip) => shared(ip), verifyCaptcha: async () => false });
      expect(await requestMagicLink(input({ ip: null }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.captcha });
      expect(sendOtp).not.toHaveBeenCalled();
    });

    it("with Turnstile off, a new address gets no email but the same reply as an existing account (audit v5 E2)", async () => {
      const log = vi.fn();
      const sendOtp = supabaseLike(["seller@example.com"]);
      const { d } = deps({ limiter: async (_e, ip) => shared(ip), sendOtp, log });
      const known = await requestMagicLink(input({ ip: null }), d);
      const fresh = await requestMagicLink(input({ ip: null, email: "new@example.com" }), d);
      expect(known).toEqual({ status: "sent", message: "Check Seller@Example.com for your sign-in link. It may take a minute." });
      expect(fresh).toEqual({ status: "sent", message: "Check new@example.com for your sign-in link. It may take a minute." });
      // Same work on both paths: one Supabase call each, with sign-ups off, so nothing is created.
      expect(sendOtp.mock.calls.map((c) => c[2])).toEqual([false, false]);
      expect(await sendOtp.mock.results[1].value).toEqual({ error: { status: 422, message: "Signups not allowed for otp" } });
      expect(log.mock.calls.some(([m]) => String(m).includes("login email not sent: new address while sign-ups are paused"))).toBe(true);
    });

    it("while capped, the per-email limit for that address still says too many (both kinds of address)", async () => {
      const sendOtp = supabaseLike(["seller@example.com"]);
      const limiter = vi.fn(async (_e: string, ip: string | null, _s: boolean) => (ip ? "ip" : "email") as "ip" | "email");
      const { d } = deps({ limiter, sendOtp });
      for (const email of ["seller@example.com", "new@example.com"]) {
        expect(await requestMagicLink(input({ ip: null, email }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.tooMany });
      }
      expect(sendOtp).not.toHaveBeenCalled();
    });

    it("while capped, other Supabase errors are still reported", async () => {
      const sendOtp = vi.fn(async () => ({ error: { status: 500, message: "smtp down" } }));
      const { d } = deps({ limiter: async (_e, ip) => shared(ip), sendOtp });
      expect(await requestMagicLink(input({ ip: null }), d)).toEqual({ status: "error", message: LOGIN_MESSAGES.sendFailed });
    });

    it("logs the full bucket at most once a minute", async () => {
      const log = vi.fn();
      const { d } = deps({ limiter: async (_e, ip) => shared(ip), log });
      for (let i = 0; i < 5; i++) await requestMagicLink(input({ ip: null, email: `a${i}@example.com` }), d);
      expect(log.mock.calls.filter(([m]) => String(m).includes("shared login bucket is full"))).toHaveLength(1);
    });
  });

  describe("(c) global cap", () => {
    /** In-memory one-hour buckets, same contract as consume_login_attempt. */
    function counter() {
      const counts = new Map<string, number>();
      return vi.fn(async (key: string, limit: number) => {
        const n = counts.get(key) ?? 0;
        if (n >= limit) return false;
        counts.set(key, n + 1);
        return true;
      });
    }

    it("warns at 80 percent, then only existing accounts get emails once the cap is reached", async () => {
      const log = vi.fn();
      const sendOtp = supabaseLike(["seller@example.com"]);
      const { d } = deps({ globalCounter: counter(), globalLimit: 5, sendOtp, log });
      const results = [];
      for (let i = 0; i < 5; i++) results.push((await requestMagicLink(input({ email: `u${i}@example.com`, ip: `10.0.0.${i}` }), d)).status);
      expect(results).toEqual(["sent", "sent", "sent", "sent", "sent"]);
      expect(log.mock.calls.filter(([m]) => String(m).includes("global login cap at 80%"))).toHaveLength(1);
      expect(log.mock.calls.some(([m]) => String(m).includes("global login cap reached"))).toBe(false);

      // Over the cap: a new address gets no email but the same reply as an existing account (E2).
      const n = sendOtp.mock.calls.length;
      expect((await requestMagicLink(input({ email: "u9@example.com", ip: "10.0.0.9" }), d)).status).toBe("sent");
      expect(await sendOtp.mock.results[n].value).toEqual({ error: { status: 422, message: "Signups not allowed for otp" } });
      expect((await requestMagicLink(input({ ip: "10.0.0.8" }), d)).status).toBe("sent");
      expect(log.mock.calls.some(([m]) => String(m).includes("global login cap reached (5 per hour)"))).toBe(true);
    });

    it("uses a default of 500 per hour, keyed by a hash only", async () => {
      const globalCounter = counter();
      const { d } = deps({ globalCounter });
      await requestMagicLink(input(), d);
      expect(globalCounter.mock.calls[0][0]).toBe(await hmacHex("test-secret", "global:login"));
      expect(globalCounter.mock.calls[0][1]).toBe(500);
      expect(globalCounter.mock.calls[1][1]).toBe(400);
    });

    it("does not count requests that a per-address or per-IP limit already refused", async () => {
      const globalCounter = counter();
      const { d } = deps({ globalCounter, limiter: async () => "email" });
      await requestMagicLink(input(), d);
      expect(globalCounter).not.toHaveBeenCalled();
    });
  });
});

describe("limitEmailKey (audit v2 B3)", () => {
  it.each([
    ["Seller@Example.com", "seller@example.com"],
    ["  seller+1@example.com ", "seller@example.com"],
    ["seller+a+b@example.com", "seller@example.com"],
    ["seller@example.com.", "seller@example.com"],
    ["s.e.l.l.e.r+x@gmail.com", "seller@gmail.com"],
    ["Seller@GoogleMail.com", "seller@gmail.com"],
    ["s.eller@example.com", "s.eller@example.com"],
    ["+only@example.com", "+only@example.com"],
  ])("%s -> %s", (raw, key) => {
    expect(limitEmailKey(raw)).toBe(key);
  });

  it("counts +tag variants against one address but sends to the address as typed", async () => {
    const { d, sendOtp, limiter } = deps();
    await requestMagicLink(input({ email: "seller+4@example.com" }), d);
    await requestMagicLink(input({ email: "SELLER+5@example.com" }), d);
    const keys = limiter.mock.calls.map((c) => c[0]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]).toBe(await hmacHex("test-secret", "email:seller@example.com"));
    expect(sendOtp.mock.calls[0][0]).toBe("seller+4@example.com");
    expect(sendOtp.mock.calls[1][0]).toBe("SELLER+5@example.com");
  });
});

describe("siteOrigin without NEXT_PUBLIC_SITE_URL (audit #7)", () => {
  const evil = new Headers({ host: "evil.example", "x-forwarded-host": "evil.example" });

  it("never trusts the Host header in production", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(siteOrigin(null, evil, "production")).toBeNull();
    expect(siteOrigin("https://evil.example/x", undefined, "production")).toBeNull();
    vi.unstubAllEnvs();
  });

  it("uses NEXT_PUBLIC_SITE_URL when set, in any environment", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://listingspark.app/");
    expect(siteOrigin(null, evil, "production")).toBe("https://listingspark.app");
    vi.unstubAllEnvs();
  });

  it("still falls back to the request in development", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(siteOrigin(null, new Headers({ host: "localhost:3000" }), "development")).toBe("http://localhost:3000");
    vi.unstubAllEnvs();
  });
});

describe("login form without JavaScript (audit #10)", () => {
  it("posts, so the email never lands in the URL", async () => {
    const { LoginForm } = await import("@/app/login/LoginForm");
    const html = renderToString(createElement(LoginForm, { next: "/" }));
    expect(html).toMatch(/<form[^>]*method="post"/);
    expect(html).not.toContain("turnstile");
  });

  it("renders the Turnstile box only when a site key is passed", async () => {
    const { LoginForm } = await import("@/app/login/LoginForm");
    const html = renderToString(createElement(LoginForm, { next: "/", turnstileSiteKey: "site" }));
    expect(html).toContain('class="turnstile"');
  });
});
