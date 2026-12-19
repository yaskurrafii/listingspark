import { describe, expect, it } from "vitest";
import { generateForUser } from "@/lib/usage/generate-for-user";
import { MESSAGES } from "@/lib/errors";
import { fakeAI, goodListing } from "./fakes/ai";
import { fakeUsageStore } from "./fakes/usage";

const input = { product: "Handmade ceramic mug" };
const manyGood = (n: number) => fakeAI(Array.from({ length: n }, () => goodListing));

describe("daily limit (fake store)", () => {
  it("allows 3 generations for a free user and blocks the 4th", async () => {
    const usage = fakeUsageStore();
    const ai = manyGood(4);
    for (let i = 1; i <= 3; i++) {
      const r = await generateForUser({ userId: "free-user", input, usage, ai });
      expect(r.usage).toMatchObject({ allowed: true, usedToday: i, dailyLimit: 3, plan: "free" });
      expect(r.listing.tags).toHaveLength(13);
    }
    await expect(generateForUser({ userId: "free-user", input, usage, ai })).rejects.toMatchObject({
      code: "limit_reached",
      status: 429,
      message: "Daily limit reached (3/3). Upgrade to Pro for unlimited.",
    });
    expect(MESSAGES.limitReached(3)).toBe("Daily limit reached (3/3). Upgrade to Pro for unlimited.");
    // The blocked attempt must not call the AI.
    expect(ai.calls).toHaveLength(3);
  });

  it("does not let Pro users hit a limit", async () => {
    const usage = fakeUsageStore({ plans: { pro: "pro" } });
    const ai = manyGood(10);
    for (let i = 0; i < 10; i++) {
      const r = await generateForUser({ userId: "pro", input, usage, ai });
      expect(r.usage).toMatchObject({ allowed: true, plan: "pro", dailyLimit: null });
    }
  });


  it("stops a Pro user at the silent daily cap with a try-tomorrow message", async () => {
    const usage = fakeUsageStore({ plans: { pro: "pro" }, proCap: 5 });
    const ai = manyGood(6);
    for (let i = 0; i < 5; i++) await generateForUser({ userId: "pro", input, usage, ai });
    const err = await generateForUser({ userId: "pro", input, usage, ai }).catch((e) => e);
    expect(err).toMatchObject({ code: "daily_cap", status: 429, message: MESSAGES.dailyCap });
    expect(err.message).not.toMatch(/\b(5|200)\b/);
    expect(ai.calls).toHaveLength(5);
  });

  it("limits are per user", async () => {
    const usage = fakeUsageStore();
    const ai = manyGood(4);
    for (let i = 0; i < 3; i++) await generateForUser({ userId: "a", input, usage, ai });
    await expect(generateForUser({ userId: "b", input, usage, ai })).resolves.toBeTruthy();
  });

  it("resets on the next UTC day", async () => {
    let now = new Date("2026-12-19T23:59:00Z");
    const usage = fakeUsageStore({ now: () => now });
    const ai = manyGood(4);
    for (let i = 0; i < 3; i++) await generateForUser({ userId: "a", input, usage, ai });
    now = new Date("2026-12-20T00:00:30Z");
    await expect(generateForUser({ userId: "a", input, usage, ai })).resolves.toBeTruthy();
  });
});
