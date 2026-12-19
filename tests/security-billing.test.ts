import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createSupabasePlanStore, customerMayUpdate } from "@/lib/billing/supabase-plan-store";
import type { PlanChange } from "@/lib/billing/types";

const USER = "11111111-1111-1111-1111-111111111111";

type Profile = { id: string; billing_customer_id: string | null; billing_subscription_id: string | null; plan: string };

/** Tiny in-memory stand-in for the PostgREST builder calls the plan store makes. */
function fakeAdmin(profiles: Profile[]) {
  const from = () => {
    const filters: ((p: Profile) => boolean)[] = [];
    let patch: Partial<Profile> | null = null;
    const builder = {
      select: () => builder,
      update: (v: Partial<Profile>) => ((patch = v), builder),
      eq: (col: keyof Profile, val: unknown) => (filters.push((p) => p[col] === val), builder),
      or: () => builder,
      maybeSingle: async () => ({ data: profiles.find((p) => filters.every((f) => f(p))) ?? null, error: null }),
      then(resolve: (r: { data: { id: string }[]; error: null }) => void) {
        const hit = profiles.filter((p) => filters.every((f) => f(p)));
        if (patch) for (const p of hit) Object.assign(p, patch);
        resolve({ data: hit.map((p) => ({ id: p.id })), error: null });
      },
    };
    return builder;
  };
  return { from } as unknown as SupabaseClient;
}

const change = (over: Partial<PlanChange> = {}): PlanChange => ({
  userId: USER,
  subscriptionId: "sub_1",
  customerId: "ctm_owner",
  status: "active",
  plan: "pro",
  proUntil: null,
  occurredAt: null,
  eventType: "subscription.updated",
  ...over,
});

describe("webhook user binding (audit #5)", () => {
  it("customerMayUpdate: first customer binds, later mismatches are refused", () => {
    expect(customerMayUpdate(null, "ctm_a")).toBe(true);
    expect(customerMayUpdate("ctm_a", "ctm_a")).toBe(true);
    expect(customerMayUpdate("ctm_a", "ctm_b")).toBe(false);
    expect(customerMayUpdate("ctm_a", null)).toBe(false);
  });

  it("binds the first paying customer to the user", async () => {
    const profiles: Profile[] = [{ id: USER, billing_customer_id: null, billing_subscription_id: null, plan: "free" }];
    const store = createSupabasePlanStore(fakeAdmin(profiles), vi.fn());
    expect(await store.applyPlan(change())).toBe(true);
    expect(profiles[0]).toMatchObject({ plan: "pro", billing_customer_id: "ctm_owner" });
  });

  it("ignores another customer's events that claim the same user id", async () => {
    const profiles: Profile[] = [
      { id: USER, billing_customer_id: "ctm_owner", billing_subscription_id: "sub_1", plan: "pro" },
    ];
    const log = vi.fn();
    const store = createSupabasePlanStore(fakeAdmin(profiles), log);
    const forged = change({ customerId: "ctm_attacker", subscriptionId: "sub_x", plan: "free", status: "canceled" });
    expect(await store.applyPlan(forged)).toBe(false);
    expect(profiles[0]).toMatchObject({ plan: "pro", billing_customer_id: "ctm_owner", billing_subscription_id: "sub_1" });
    expect(log.mock.calls[0][0]).toContain("customer does not match");
    expect(log.mock.calls[0][0]).not.toContain("ctm_");
  });

  it("still applies the bound customer's own changes", async () => {
    const profiles: Profile[] = [
      { id: USER, billing_customer_id: "ctm_owner", billing_subscription_id: "sub_1", plan: "pro" },
    ];
    const store = createSupabasePlanStore(fakeAdmin(profiles), vi.fn());
    expect(await store.applyPlan(change({ plan: "free", status: "canceled" }))).toBe(true);
    expect(profiles[0].plan).toBe("free");
  });

  it("returns false for an unknown user id", async () => {
    const store = createSupabasePlanStore(fakeAdmin([]), vi.fn());
    expect(await store.applyPlan(change())).toBe(false);
  });
});
