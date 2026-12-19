import { describe, expect, it } from "vitest";
import { securityHeaders } from "@/lib/security-headers";
import nextConfig from "../next.config";

const asMap = (list: { key: string; value: string }[]) => new Map(list.map((h) => [h.key, h.value]));

describe("security headers (audit #3)", () => {
  it("sets the basic hardening headers", () => {
    const h = asMap(securityHeaders("development"));
    expect(h.get("X-Frame-Options")).toBe("DENY");
    expect(h.get("X-Content-Type-Options")).toBe("nosniff");
    expect(h.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(h.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(h.get("Permissions-Policy")).toContain("camera=()");
  });

  it("does not restrict scripts, frames or connections (Paddle.js, Turnstile, Supabase)", () => {
    const csp = asMap(securityHeaders("production")).get("Content-Security-Policy") ?? "";
    for (const directive of ["default-src", "script-src", "frame-src", "connect-src", "style-src"]) {
      expect(csp).not.toContain(directive);
    }
    expect(asMap(securityHeaders()).get("Permissions-Policy")).not.toContain("payment");
  });

  it("sends HSTS only in production", () => {
    expect(asMap(securityHeaders("development")).has("Strict-Transport-Security")).toBe(false);
    expect(asMap(securityHeaders("test")).has("Strict-Transport-Security")).toBe(false);
    expect(asMap(securityHeaders("production")).get("Strict-Transport-Security")).toMatch(/max-age=\d+/);
  });

  it("next.config applies them to every path and hides x-powered-by", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    const rules = await nextConfig.headers!();
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/:path*");
    expect(asMap(rules[0].headers).get("X-Frame-Options")).toBe("DENY");
  });
});
