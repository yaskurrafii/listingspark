import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleLemonWebhook, planForStatus, type PlanStore, type PlanUpdate } from "@/lib/billing/webhook";
import { verifyLemonSignature } from "@/lib/billing/signature";
import { buildCheckoutUrl } from "@/lib/billing/checkout";

const SECRET = "test-signing-secret";
const USER = "6f1c0c7e-6a0e-4c55-9d43-2f1f6c1f0a11";

function sign(body: string, secret = SECRET) {
  return createHmac("sha256", secret).update(body).digest("hex");
}

function event(name: string, status: string, userId: string | null = USER) {
  return JSON.stringify({
    meta: { event_name: name, test_mode: true, ...(userId ? { custom_data: { user_id: userId } } : {}) },
    data: { type: "subscriptions", id: "12345", attributes: { status, customer_id: 777 } },
  });
}

/** Fake profiles table keyed by user id. */
function fakePlans(users: string[] = [USER]) {
  const rows = new Map(users.map((id) => [id, { plan: "free", subscriptionId: null as string | null }]));
  const updates: PlanUpdate[] = [];
  const store: PlanStore = {
    async applyPlan(u) {
      updates.push(u);
      const id = u.userId ?? [...rows].find(([, r]) => r.subscriptionId === u.subscriptionId)?.[0];
      const row = id ? rows.get(id) : undefined;
      if (!row) return false;
      row.plan = u.plan;
      row.subscriptionId = u.subscriptionId;
      return true;
    },
  };
  return { store, rows, updates };
}

describe("Lemon Squeezy signature", () => {
  it("accepts a valid signature and rejects a wrong or missing one", async () => {
    const body = event("subscription_created", "active");
    expect(await verifyLemonSignature(body, sign(body), SECRET)).toBe(true);
    expect(await verifyLemonSignature(body, sign(body, "other"), SECRET)).toBe(false);
    expect(await verifyLemonSignature(body + " ", sign(body), SECRET)).toBe(false);
    expect(await verifyLemonSignature(body, null, SECRET)).toBe(false);
    expect(await verifyLemonSignature(body, sign(body), undefined)).toBe(false);
  });

  it("rejects an invalid signature with 401 and does not touch plans", async () => {
    const { store, updates } = fakePlans();
    const body = event("subscription_created", "active");
    const r = await handleLemonWebhook(body, "deadbeef", { secret: SECRET, plans: store });
    expect(r.status).toBe(401);
    expect(updates).toHaveLength(0);
  });
});

describe("Lemon Squeezy webhook -> plan", () => {
  const send = (body: string, plans: PlanStore) => handleLemonWebhook(body, sign(body), { secret: SECRET, plans });

  it("subscription_created (active) makes the user Pro", async () => {
    const { store, rows } = fakePlans();
    const r = await send(event("subscription_created", "active"), store);
    expect(r).toEqual({ status: 200, body: { ok: true, message: "Plan set to pro" } });
    expect(rows.get(USER)?.plan).toBe("pro");
  });

  it("subscription_expired puts the user back on Free", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription_created", "active"), store);
    await send(event("subscription_expired", "expired"), store);
    expect(rows.get(USER)?.plan).toBe("free");
  });

  it("subscription_cancelled keeps Pro until the period ends (expired event)", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription_created", "active"), store);
    await send(event("subscription_cancelled", "cancelled"), store);
    expect(rows.get(USER)?.plan).toBe("pro");
  });

  it("subscription_updated without custom data matches by subscription id", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription_created", "active"), store);
    await send(event("subscription_updated", "unpaid", null), store);
    expect(rows.get(USER)?.plan).toBe("free");
  });

  it("ignores unrelated events and reports unknown users without erroring", async () => {
    const { store, updates } = fakePlans();
    expect((await send(event("order_created", "paid"), store)).status).toBe(200);
    expect(updates).toHaveLength(0);
    const unknown = await send(event("subscription_created", "active", "00000000-0000-0000-0000-000000000000"), store);
    expect(unknown).toEqual({ status: 200, body: { ok: false, message: "No matching user" } });
  });

  it("maps statuses to plans", () => {
    expect(["active", "on_trial", "past_due", "cancelled"].map(planForStatus)).toEqual(["pro", "pro", "pro", "pro"]);
    expect(["expired", "unpaid", "paused"].map(planForStatus)).toEqual(["free", "free", "free"]);
  });

  it("returns 500 when the secret is not configured", async () => {
    const body = event("subscription_created", "active");
    expect((await handleLemonWebhook(body, sign(body), { secret: undefined, plans: fakePlans().store })).status).toBe(500);
  });
});

describe("checkout URL", () => {
  it("carries the user id as custom data", () => {
    const url = new URL(buildCheckoutUrl("https://store.lemonsqueezy.com/checkout/buy/abc", USER, "a@b.co"));
    expect(url.searchParams.get("checkout[custom][user_id]")).toBe(USER);
    expect(url.searchParams.get("checkout[email]")).toBe("a@b.co");
  });
});
