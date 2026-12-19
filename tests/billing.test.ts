import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  SIGNATURE_TOLERANCE_SECONDS,
  paddleWebhook,
  parsePaddleEvent,
  planForPaddleStatus,
  verifyPaddleSignature,
} from "@/lib/billing/paddle";
import type { PlanChange, PlanStore } from "@/lib/billing/types";
import { handleBillingWebhook } from "@/lib/billing/webhook";

// Fake values only. Real keys never go in tests.
const SECRET = "pdl_ntfset_test_fake_secret";
const USER = "6f1c0c7e-6a0e-4c55-9d43-2f1f6c1f0a11";
const NOW_MS = Date.parse("2026-12-19T12:00:00Z");
const NOW_TS = Math.floor(NOW_MS / 1000);
const PERIOD_END = "2027-01-19T12:00:00.000Z";

function sign(body: string, ts = NOW_TS, secret = SECRET) {
  const h1 = createHmac("sha256", secret).update(`${ts}:${body}`).digest("hex");
  return `ts=${ts};h1=${h1}`;
}

type SubOpts = {
  userId?: string | null;
  scheduledCancel?: boolean;
  occurredAt?: string;
  customData?: unknown;
};

function event(eventType: string, status: string, o: SubOpts = {}) {
  const userId = o.userId === undefined ? USER : o.userId;
  return JSON.stringify({
    event_id: "evt_01test",
    event_type: eventType,
    occurred_at: o.occurredAt ?? "2026-12-19T11:59:00.000Z",
    notification_id: "ntf_01test",
    data: {
      id: "sub_01test",
      status,
      customer_id: "ctm_01test",
      custom_data: o.customData !== undefined ? o.customData : userId ? { user_id: userId } : null,
      current_billing_period:
        status === "canceled" ? null : { starts_at: "2026-12-19T12:00:00.000Z", ends_at: PERIOD_END },
      scheduled_change: o.scheduledCancel
        ? { action: "cancel", effective_at: PERIOD_END, resume_at: null }
        : null,
    },
  });
}

/** Fake profiles table: matches by user id, else by subscription id; ignores older events. */
function fakePlans(users: string[] = [USER]) {
  type Row = { plan: string; subscriptionId: string | null; proUntil: string | null; eventAt: string | null };
  const rows = new Map<string, Row>(
    users.map((id) => [id, { plan: "free", subscriptionId: null, proUntil: null, eventAt: null }]),
  );
  const changes: PlanChange[] = [];
  const store: PlanStore = {
    async applyPlan(c) {
      changes.push(c);
      const id = c.userId ?? [...rows].find(([, r]) => r.subscriptionId === c.subscriptionId)?.[0];
      const row = id ? rows.get(id) : undefined;
      if (!row) return false;
      if (c.occurredAt && row.eventAt && row.eventAt > c.occurredAt) return false;
      Object.assign(row, { plan: c.plan, subscriptionId: c.subscriptionId, proUntil: c.proUntil, eventAt: c.occurredAt });
      return true;
    },
  };
  return { store, rows, changes };
}

function send(body: string, plans: PlanStore | null, header: string | null = sign(body)) {
  const headers = new Headers(header ? { "Paddle-Signature": header } : {});
  return handleBillingWebhook(body, headers, { provider: paddleWebhook, secret: SECRET, plans, nowMs: NOW_MS });
}

describe("Paddle signature", () => {
  const body = event("subscription.created", "active");

  it("accepts a valid signature", async () => {
    expect(await verifyPaddleSignature(body, sign(body), SECRET, NOW_MS)).toBe(true);
  });

  it("accepts any matching h1 during secret rotation", async () => {
    const good = sign(body).split(";")[1];
    expect(await verifyPaddleSignature(body, `ts=${NOW_TS};h1=${"0".repeat(64)};${good}`, SECRET, NOW_MS)).toBe(true);
  });

  it("rejects a wrong secret, a changed body, or a malformed header", async () => {
    expect(await verifyPaddleSignature(body, sign(body, NOW_TS, "other"), SECRET, NOW_MS)).toBe(false);
    expect(await verifyPaddleSignature(body + " ", sign(body), SECRET, NOW_MS)).toBe(false);
    expect(await verifyPaddleSignature(body, "h1=abc", SECRET, NOW_MS)).toBe(false);
    expect(await verifyPaddleSignature(body, `ts=${NOW_TS}`, SECRET, NOW_MS)).toBe(false);
  });

  it("rejects a missing signature or missing secret", async () => {
    expect(await verifyPaddleSignature(body, null, SECRET, NOW_MS)).toBe(false);
    expect(await verifyPaddleSignature(body, sign(body), undefined, NOW_MS)).toBe(false);
  });

  it("rejects a stale (or far-future) timestamp", async () => {
    const old = NOW_TS - SIGNATURE_TOLERANCE_SECONDS - 1;
    const future = NOW_TS + SIGNATURE_TOLERANCE_SECONDS + 1;
    expect(await verifyPaddleSignature(body, sign(body, old), SECRET, NOW_MS)).toBe(false);
    expect(await verifyPaddleSignature(body, sign(body, future), SECRET, NOW_MS)).toBe(false);
    expect(await verifyPaddleSignature(body, sign(body, NOW_TS - 60), SECRET, NOW_MS)).toBe(true);
  });

  it("the webhook answers 401 for invalid, missing or stale signatures and never touches plans", async () => {
    const { store, changes } = fakePlans();
    expect((await send(body, store, "ts=1;h1=deadbeef")).status).toBe(401);
    expect((await send(body, store, null)).status).toBe(401);
    expect((await send(body, store, sign(body, NOW_TS - 3600))).status).toBe(401);
    expect(changes).toHaveLength(0);
  });

  it("the webhook answers 500 when the secret is not configured, and logs the env name but never a secret", async () => {
    const headers = new Headers({ "Paddle-Signature": sign(body) });
    const logged: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      logged.push(args.map(String).join(" "));
    });
    try {
      for (const secret of [undefined, ""]) {
        const r = await handleBillingWebhook(body, headers, {
          provider: paddleWebhook,
          secret,
          plans: fakePlans().store,
          nowMs: NOW_MS,
        });
        expect(r).toEqual({ status: 500, body: { ok: false, message: "Webhook secret not configured" } });
      }
    } finally {
      spy.mockRestore();
    }
    expect(logged.join("\n")).toContain("PADDLE_WEBHOOK_SECRET is not set");
    expect(logged.join("\n")).not.toContain(SECRET);
  });

  it("an unsigned (even empty) POST is 401, with or without a configured secret", async () => {
    for (const secret of [SECRET, undefined]) {
      for (const raw of ["", body]) {
        const r = await handleBillingWebhook(raw, new Headers(), {
          provider: paddleWebhook,
          secret,
          plans: fakePlans().store,
          nowMs: NOW_MS,
        });
        expect(r).toEqual({ status: 401, body: { ok: false, message: "Missing signature" } });
      }
    }
  });

  it("a correctly signed but malformed or empty body is 400", async () => {
    const { store, changes } = fakePlans();
    for (const raw of ["", "{not json", "[]", JSON.stringify({ data: {} })]) {
      expect((await send(raw, store)).status).toBe(400);
    }
    expect(changes).toHaveLength(0);
  });

  it("a valid event with no database answers 500 so Paddle retries", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await send(event("subscription.created", "active"), null);
      expect(r).toEqual({ status: 500, body: { ok: false, message: "Database not configured" } });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("Paddle webhook -> plan", () => {
  it("subscription.created and subscription.activated make the user Pro", async () => {
    for (const type of ["subscription.created", "subscription.activated"]) {
      const { store, rows } = fakePlans();
      const r = await send(event(type, "active"), store);
      expect(r).toEqual({ status: 200, body: { ok: true, message: "Plan set to pro" } });
      expect(rows.get(USER)).toMatchObject({ plan: "pro", subscriptionId: "sub_01test", proUntil: null });
    }
  });

  it("a scheduled cancel keeps Pro until the end of the paid period", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription.created", "active", { occurredAt: "2026-12-19T11:00:00Z" }), store);
    await send(event("subscription.updated", "active", { scheduledCancel: true }), store);
    expect(rows.get(USER)).toMatchObject({ plan: "pro", proUntil: PERIOD_END });
  });

  it("subscription.canceled puts the user back on Free", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription.created", "active", { occurredAt: "2026-12-19T11:00:00Z" }), store);
    await send(event("subscription.canceled", "canceled"), store);
    expect(rows.get(USER)).toMatchObject({ plan: "free", proUntil: null });
  });

  it("past_due keeps Pro while Paddle retries the payment", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription.past_due", "past_due"), store);
    expect(rows.get(USER)?.plan).toBe("pro");
  });

  it("an older event arriving late does not undo a newer one", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription.canceled", "canceled", { occurredAt: "2026-12-19T11:59:00Z" }), store);
    const late = await send(event("subscription.activated", "active", { occurredAt: "2026-12-19T11:00:00Z" }), store);
    expect(late.status).toBe(200);
    expect(rows.get(USER)?.plan).toBe("free");
  });

  it("missing custom_data falls back to the subscription id", async () => {
    const { store, rows } = fakePlans();
    await send(event("subscription.created", "active", { occurredAt: "2026-12-19T11:00:00Z" }), store);
    await send(event("subscription.canceled", "canceled", { userId: null }), store);
    expect(rows.get(USER)?.plan).toBe("free");
  });

  it("an unknown user, or no custom_data and an unknown subscription, is answered safely", async () => {
    const { store, rows } = fakePlans();
    const unknown = await send(
      event("subscription.created", "active", { userId: "00000000-0000-0000-0000-000000000000" }),
      store,
    );
    expect(unknown).toEqual({ status: 200, body: { ok: false, message: "No matching user, or an older event" } });
    for (const customData of [null, {}, { user_id: 42 }, "not-an-object"]) {
      const r = await send(event("subscription.created", "active", { customData }), store);
      expect(r.status).toBe(200);
      expect(r.body.ok).toBe(false);
    }
    expect(rows.get(USER)?.plan).toBe("free");
  });

  it("ignores events it does not use, and rejects broken bodies with 400", async () => {
    const { store, changes } = fakePlans();
    const tx = JSON.stringify({ event_type: "transaction.completed", data: { id: "txn_01" } });
    expect(await send(tx, store)).toEqual({ status: 200, body: { ok: true, message: "Ignored transaction.completed event" } });
    expect((await send("{not json", store)).status).toBe(400);
    expect((await send(JSON.stringify({ event_type: "subscription.updated", data: {} }), store)).status).toBe(400);
    expect(changes).toHaveLength(0);
  });

  it("maps Paddle statuses to plans", () => {
    expect(["active", "trialing", "past_due"].map(planForPaddleStatus)).toEqual(["pro", "pro", "pro"]);
    expect(["canceled", "paused", "something_new"].map(planForPaddleStatus)).toEqual(["free", "free", "free"]);
  });

  it("parses the fields the plan store needs", () => {
    const parsed = parsePaddleEvent(event("subscription.updated", "active", { scheduledCancel: true }));
    expect(parsed).toEqual({
      kind: "change",
      change: {
        userId: USER,
        subscriptionId: "sub_01test",
        customerId: "ctm_01test",
        status: "active",
        plan: "pro",
        proUntil: PERIOD_END,
        occurredAt: "2026-12-19T11:59:00.000Z",
        eventType: "subscription.updated",
      },
    });
  });
});
