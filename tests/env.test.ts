import { afterEach, describe, expect, it, vi } from "vitest";
import { serverEnv } from "@/lib/env";

describe("PRO_DAILY_CAP env var", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses a positive whole number when set", () => {
    vi.stubEnv("PRO_DAILY_CAP", " 150 ");
    expect(serverEnv.proDailyCap()).toBe(150);
  });

  it("falls back to the built-in default (undefined) when missing or invalid", () => {
    for (const v of ["", "0", "-3", "abc", "2.5"]) {
      vi.stubEnv("PRO_DAILY_CAP", v);
      expect(serverEnv.proDailyCap()).toBeUndefined();
    }
  });
});
