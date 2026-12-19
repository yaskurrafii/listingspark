import { describe, expect, it, vi } from "vitest";
import {
  NETWORK_MESSAGE,
  SERVER_MESSAGE,
  callJson,
  catchThrown,
  messageForThrown,
} from "@/lib/fetch-result";
import { toLastResult, type LastResult, type LastResultStore } from "@/lib/listing/last-result";
import { generateForUser } from "@/lib/usage/generate-for-user";
import { fakeAI, goodListing } from "./fakes/ai";
import { fakeUsageStore } from "./fakes/usage";

type Api = { ok: boolean };
const isApi = (v: unknown): v is Api => !!v && typeof v === "object" && typeof (v as Api).ok === "boolean";
const offline = () => Promise.reject(new TypeError("Failed to fetch"));

describe("network vs server errors (QA bug 5)", () => {
  it("only a request that gets no answer is a network error", async () => {
    expect(await callJson(offline, isApi)).toEqual({ kind: "network" });
  });

  it("a 502 HTML page, empty body, or foreign JSON is our fault, not the user's internet", async () => {
    const html = () => Promise.resolve(new Response("<html><h1>502 Bad Gateway</h1></html>", { status: 502 }));
    const empty = () => Promise.resolve(new Response("", { status: 500 }));
    const foreign = () => Promise.resolve(new Response(JSON.stringify({ error: "upstream" }), { status: 503 }));
    for (const req of [html, empty, foreign]) expect(await callJson(req, isApi)).toEqual({ kind: "server" });
  });

  it("our JSON answers pass through, even with an error status", async () => {
    const res = () => Promise.resolve(new Response(JSON.stringify({ ok: false }), { status: 429 }));
    expect(await callJson(res, isApi)).toEqual({ kind: "data", data: { ok: false } });
  });

  it("picks the message from what was thrown", () => {
    expect(messageForThrown(new TypeError("Failed to fetch"))).toBe(NETWORK_MESSAGE);
    expect(messageForThrown(new Error("Internal Server Error"))).toBe(SERVER_MESSAGE);
    expect(SERVER_MESSAGE).not.toMatch(/internet/i);
  });
});

describe("sign-in when the request fails (QA bug 1)", () => {
  type S = { status: string; message?: string };
  const onThrow = (message: string): S => ({ status: "error", message });

  it("an offline submit becomes an inline error state, not a thrown error", async () => {
    const send = catchThrown<S, FormData>(() => offline(), onThrow);
    await expect(send({ status: "idle" }, new FormData())).resolves.toEqual({ status: "error", message: NETWORK_MESSAGE });
  });

  it("a server crash gets the neutral message, and a retry that works goes through", async () => {
    let calls = 0;
    const send = catchThrown<S, FormData>(async () => {
      calls++;
      if (calls === 1) throw new Error("boom");
      return { status: "sent" };
    }, onThrow);
    expect(await send({ status: "idle" }, new FormData())).toEqual({ status: "error", message: SERVER_MESSAGE });
    expect(await send({ status: "error" }, new FormData())).toEqual({ status: "sent" });
  });
});

function memoryStore(fail = false) {
  const rows = new Map<string, LastResult>();
  const store: LastResultStore = {
    async save(userId, r) {
      if (fail) throw new Error("table missing");
      rows.set(userId, r);
    },
    async load(userId) {
      return rows.get(userId) ?? null;
    },
  };
  return { store, rows };
}

describe("last result kept on the server (QA bug 4)", () => {
  const input = { product: "Handmade ceramic mug" };

  it("a successful generate saves the listing for the user, newest wins", async () => {
    const { store } = memoryStore();
    const usage = fakeUsageStore();
    const ai = fakeAI([goodListing, goodListing]);
    const first = await generateForUser({ userId: "u1", input, usage, ai, lastResult: store });
    expect(await store.load("u1")).toEqual({ product: "Handmade ceramic mug", listing: first.listing });
    await generateForUser({ userId: "u1", input: { product: "Linen apron" }, usage, ai, lastResult: store });
    expect((await store.load("u1"))?.product).toBe("Linen apron");
    expect(await store.load("someone-else")).toBeNull();
  });

  it("a failed save never breaks the response or refunds the try", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const usage = fakeUsageStore();
      const r = await generateForUser({
        userId: "u2",
        input,
        usage,
        ai: fakeAI([goodListing]),
        lastResult: memoryStore(true).store,
      });
      expect(r.listing.tags).toHaveLength(13);
      expect(r.usage.usedToday).toBe(1);
      expect(usage.refunds).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("an AI failure saves nothing (and refunds as before)", async () => {
    const { store, rows } = memoryStore();
    const usage = fakeUsageStore();
    await expect(
      generateForUser({ userId: "u3", input, usage, ai: fakeAI([new Error("down"), new Error("down")]), lastResult: store }),
    ).rejects.toBeTruthy();
    expect(rows.size).toBe(0);
  });

  it("stored JSON is checked before it reaches the page", () => {
    const listing = { title: "Mug", tags: ["a", "b"], description: "Nice." };
    expect(toLastResult("Mug", listing)).toEqual({ product: "Mug", listing });
    expect(toLastResult(null, listing)?.product).toBe("");
    for (const bad of [null, "x", { title: "t", tags: "a", description: "d" }, { title: 1, tags: [], description: "d" }, { title: "t", tags: [1], description: "d" }]) {
      expect(toLastResult("Mug", bad)).toBeNull();
    }
  });
});
