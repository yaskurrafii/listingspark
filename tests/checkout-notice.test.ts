import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONFIRM_CHECKS,
  CONFIRMING_MESSAGE,
  NOT_CONFIRMED_MESSAGE,
  checkoutNotice,
  confirmMessage,
} from "@/lib/billing/checkout-notice";

describe("pricing page after checkout", () => {
  it("does not thank anyone who just typed ?checkout=success without being Pro", () => {
    expect(checkoutNotice({ checkout: "success", signedIn: true, plan: "free" })).toBe("confirming");
    expect(checkoutNotice({ checkout: "success", signedIn: true, plan: null })).toBe("confirming");
  });

  it("thanks only a signed-in user whose stored plan is Pro", () => {
    expect(checkoutNotice({ checkout: "success", signedIn: true, plan: "pro" })).toBe("thanks");
  });

  it("shows nothing to a signed-out visitor or without the success flag", () => {
    expect(checkoutNotice({ checkout: "success", signedIn: false, plan: null })).toBe("none");
    expect(checkoutNotice({ checkout: undefined, signedIn: true, plan: "pro" })).toBe("none");
    expect(checkoutNotice({ checkout: "cancel", signedIn: true, plan: "free" })).toBe("none");
  });

  it("keeps confirming for a few checks, then says the payment is not confirmed yet", () => {
    for (let n = 0; n < CONFIRM_CHECKS; n++) expect(confirmMessage(n)).toBe(CONFIRMING_MESSAGE);
    expect(confirmMessage(CONFIRM_CHECKS)).toBe(NOT_CONFIRMED_MESSAGE);
    expect(NOT_CONFIRMED_MESSAGE).toBe("Payment not confirmed yet. Refresh in a minute or contact us.");
  });
});

describe("favicon", () => {
  it("is an SVG app icon in the brand colors", () => {
    const svg = readFileSync("src/app/icon.svg", "utf8");
    expect(svg).toMatch(/^<svg[^>]+viewBox="0 0 32 32"/);
    expect(svg).toContain("#F2B441");
    expect(svg).toContain("#22201C");
  });
});

describe("Pro status on /pricing (audit #9)", () => {
  it("is shown only for a plan the server read as pro", async () => {
    const { showsProStatus } = await import("@/lib/billing/checkout-notice");
    expect(showsProStatus("pro")).toBe(true);
    expect(showsProStatus("free")).toBe(false);
    expect(showsProStatus(null)).toBe(false);
  });

  it("no longer reads ?already= from the URL", () => {
    const page = readFileSync("src/app/pricing/page.tsx", "utf8");
    const button = readFileSync("src/components/UpgradeButton.tsx", "utf8");
    expect(page).not.toMatch(/already/);
    expect(button).not.toContain("already=pro");
  });
});
