import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOGIN_MESSAGES,
  clientIp,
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
  const sendOtp = vi.fn(async () => ({ error: null }));
  const limiter = vi.fn(async (_emailHash: string, _ipHash: string | null) => "ok" as const);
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

  it("skips the IP part when the IP is unknown", async () => {
    const { d, limiter } = deps();
    await requestMagicLink(input({ ip: null }), d);
    expect(limiter.mock.calls[0][1]).toBeNull();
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

describe("clientIp", () => {
  it("prefers cf-connecting-ip, then x-real-ip, then the first x-forwarded-for", () => {
    expect(clientIp(new Headers({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-real-ip": "2.2.2.2" }))).toBe("2.2.2.2");
    expect(clientIp(new Headers({ "x-forwarded-for": " 3.3.3.3, 10.0.0.1" }))).toBe("3.3.3.3");
    expect(clientIp(new Headers())).toBeNull();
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
