import { describe, expect, it } from "vitest";
import { SESSION_MAX_AGE_SECONDS, hardenSessionCookie } from "@/lib/supabase/cookie-options";

describe("session cookie lifetime (audit #6)", () => {
  it("caps the 400-day default from @supabase/ssr to 30 days", () => {
    const out = hardenSessionCookie({ path: "/", sameSite: "lax", httpOnly: false, maxAge: 400 * 24 * 60 * 60 });
    expect(out).toEqual({ path: "/", sameSite: "lax", httpOnly: true, maxAge: SESSION_MAX_AGE_SECONDS });
    expect(SESSION_MAX_AGE_SECONDS).toBe(2_592_000);
  });

  it("keeps maxAge 0 so sign-out still deletes the cookie", () => {
    expect(hardenSessionCookie({ maxAge: 0 }).maxAge).toBe(0);
  });

  it("adds a max age when none is given and keeps shorter ones", () => {
    expect(hardenSessionCookie(undefined).maxAge).toBe(SESSION_MAX_AGE_SECONDS);
    expect(hardenSessionCookie({ maxAge: 3600 }).maxAge).toBe(3600);
  });

  it("does not change the caller's object", () => {
    const original = { maxAge: 999_999_999 };
    hardenSessionCookie(original);
    expect(original.maxAge).toBe(999_999_999);
  });

  it("the library still forces 400 days (why the cap lives in setAll)", async () => {
    const { DEFAULT_COOKIE_OPTIONS } = await import("@supabase/ssr");
    expect(DEFAULT_COOKIE_OPTIONS.maxAge).toBe(400 * 24 * 60 * 60);
  });
});
