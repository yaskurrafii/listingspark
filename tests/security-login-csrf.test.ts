import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToString } from "react-dom/server";
import { isSameOriginPost, parseOtpType, parseTokenHash } from "@/lib/auth/otp-confirm";

const auth = {
  exchangeCodeForSession: vi.fn(async (_code: string) => ({ error: null as Error | null })),
  verifyOtp: vi.fn(async (_args: { token_hash: string; type: string }) => ({ error: null as Error | null })),
};
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));

const { GET, POST } = await import("@/app/auth/callback/route");
const { default: ConfirmSignInPage } = await import("@/app/auth/confirm/page");

const ORIGIN = "http://localhost:3000";
const TOKEN = "pkce_0123456789abcdef0123456789abcdef";

function postForm(fields: Record<string, string>, headers: Record<string, string>) {
  return new NextRequest(`${ORIGIN}/auth/callback`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(fields).toString(),
  });
}

beforeEach(() => {
  auth.exchangeCodeForSession.mockClear();
  auth.verifyOtp.mockClear();
  auth.verifyOtp.mockResolvedValue({ error: null });
});

describe("isSameOriginPost", () => {
  const h = (init: Record<string, string>) => new Headers(init);
  it("accepts Sec-Fetch-Site same-origin", () => {
    expect(isSameOriginPost(h({ "sec-fetch-site": "same-origin" }), ORIGIN)).toBe(true);
  });
  it.each(["cross-site", "same-site", "none"])("rejects Sec-Fetch-Site %s even with a matching Origin", (site) => {
    expect(isSameOriginPost(h({ "sec-fetch-site": site, origin: ORIGIN }), ORIGIN)).toBe(false);
  });
  it("falls back to an exact Origin match", () => {
    expect(isSameOriginPost(h({ origin: ORIGIN }), ORIGIN)).toBe(true);
    expect(isSameOriginPost(h({ origin: "https://evil.example" }), ORIGIN)).toBe(false);
    expect(isSameOriginPost(h({ origin: "null" }), ORIGIN)).toBe(false);
  });
  it("rejects a request with neither header", () => {
    expect(isSameOriginPost(h({}), ORIGIN)).toBe(false);
  });
});

describe("parseOtpType / parseTokenHash", () => {
  it("allows only known email OTP types", () => {
    expect(parseOtpType("magiclink")).toBe("magiclink");
    expect(parseOtpType("email")).toBe("email");
    expect(parseOtpType("sms")).toBeNull();
    expect(parseOtpType(null)).toBeNull();
  });
  it("allows only token-like values", () => {
    expect(parseTokenHash(TOKEN)).toBe(TOKEN);
    expect(parseTokenHash("<script>")).toBeNull();
    expect(parseTokenHash("short")).toBeNull();
    expect(parseTokenHash("a".repeat(600))).toBeNull();
  });
});

describe("GET /auth/callback (audit v2 B2)", () => {
  it("does not verify a token_hash link; it sends the user to the confirmation page", async () => {
    const res = await GET(
      new NextRequest(`${ORIGIN}/auth/callback?token_hash=${TOKEN}&type=magiclink&next=/..//evil.example/phish`),
    );
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(res.status).toBe(303);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.origin).toBe(ORIGIN);
    expect(loc.pathname).toBe("/auth/confirm");
    expect(loc.searchParams.get("token_hash")).toBe(TOKEN);
    expect(loc.searchParams.get("type")).toBe("magiclink");
    expect(loc.searchParams.get("next")).toBe("/");
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("still exchanges a PKCE code and redirects to a safe next", async () => {
    const res = await GET(new NextRequest(`${ORIGIN}/auth/callback?code=abc&next=%2Fpricing`));
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(res.headers.get("location")).toBe(`${ORIGIN}/pricing`);
  });

  it("never redirects a PKCE login off-site", async () => {
    const res = await GET(new NextRequest(`${ORIGIN}/auth/callback?code=abc&next=/..//evil.example/phish`));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/`);
  });

  it("sends a failed PKCE exchange to the login error", async () => {
    auth.exchangeCodeForSession.mockResolvedValueOnce({ error: new Error("bad") });
    const res = await GET(new NextRequest(`${ORIGIN}/auth/callback?code=abc`));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?error=link`);
  });

  it("rejects an unknown OTP type without verifying", async () => {
    const res = await GET(new NextRequest(`${ORIGIN}/auth/callback?token_hash=${TOKEN}&type=sms`));
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?error=link`);
  });
});

describe("POST /auth/callback (confirmation)", () => {
  const fields = { token_hash: TOKEN, type: "magiclink", next: "/pricing" };

  it("verifies the OTP for a same-origin POST and redirects with 303", async () => {
    const res = await POST(postForm(fields, { "sec-fetch-site": "same-origin", origin: ORIGIN }));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ token_hash: TOKEN, type: "magiclink" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`${ORIGIN}/pricing`);
  });

  it("accepts a matching Origin when Sec-Fetch-Site is missing", async () => {
    const res = await POST(postForm(fields, { origin: ORIGIN }));
    expect(res.status).toBe(303);
    expect(auth.verifyOtp).toHaveBeenCalledOnce();
  });

  it.each([
    ["cross-site form", { "sec-fetch-site": "cross-site", origin: "https://evil.example" }],
    ["foreign Origin", { origin: "https://evil.example" }],
    ["no Origin and no Sec-Fetch-Site", {}],
  ])("refuses a %s with 403 and does not verify", async (_label, headers) => {
    const res = await POST(postForm(fields, headers as Record<string, string>));
    expect(res.status).toBe(403);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("keeps next on our origin", async () => {
    const res = await POST(postForm({ ...fields, next: "/%2e%2e//evil.example" }, { "sec-fetch-site": "same-origin" }));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/`);
  });

  it("sends an expired token to the login error", async () => {
    auth.verifyOtp.mockResolvedValueOnce({ error: new Error("expired") });
    const res = await POST(postForm(fields, { "sec-fetch-site": "same-origin" }));
    expect(res.headers.get("location")).toBe(`${ORIGIN}/login?error=link`);
  });
});

describe("/auth/confirm page", () => {
  it("renders a POST form back to /auth/callback with the token and a safe next", async () => {
    const html = renderToString(
      await ConfirmSignInPage({
        searchParams: Promise.resolve({ token_hash: TOKEN, type: "magiclink", next: "/..//evil.example" }),
      }),
    );
    expect(html).toContain('method="post"');
    expect(html).toContain('action="/auth/callback"');
    expect(html).toContain(`value="${TOKEN}"`);
    expect(html).toContain('name="next" value="/"');
    expect(html).toContain("Continue signing in?");
  });

  it("shows an error and no form for a bad link", async () => {
    const html = renderToString(
      await ConfirmSignInPage({ searchParams: Promise.resolve({ token_hash: "<x>", type: "magiclink" }) }),
    );
    expect(html).not.toContain("<form");
    expect(html).toContain("not valid");
  });
});
