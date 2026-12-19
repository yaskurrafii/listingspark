import { describe, expect, it, vi } from "vitest";
import { MAX_WEBHOOK_BODY_BYTES, readBodyCapped } from "@/lib/read-body";

vi.mock("@/lib/supabase/server", () => ({ createSupabaseAdminClient: () => null }));

function streamOf(chunks: number, size: number, onPull: () => void = () => {}): ReadableStream<Uint8Array> {
  let sent = 0;
  return new ReadableStream({
    pull(controller) {
      onPull();
      if (sent++ >= chunks) return controller.close();
      controller.enqueue(new Uint8Array(size).fill(97));
    },
  });
}

describe("webhook body limits (audit #8)", () => {
  it("reads a normal body exactly, including multi-byte text", async () => {
    const res = await readBodyCapped(new Request("http://x", { method: "POST", body: '{"a":"é✓"}' }));
    expect(res).toEqual({ ok: true, text: '{"a":"é✓"}' });
  });

  it("rejects a declared Content-Length over the cap without reading", async () => {
    const req = new Request("http://x", {
      method: "POST",
      body: "small",
      headers: { "content-length": String(MAX_WEBHOOK_BODY_BYTES + 1) },
    });
    expect(await readBodyCapped(req)).toEqual({ ok: false, status: 413 });
  });

  it("stops a chunked body as soon as it passes the cap", async () => {
    const pulled = vi.fn();
    const body = streamOf(1000, 64 * 1024, pulled);
    const req = new Request("http://x", { method: "POST", body, duplex: "half" } as RequestInit);
    const res = await readBodyCapped(req, 256 * 1024);
    expect(res).toEqual({ ok: false, status: 413 });
    expect(pulled.mock.calls.length).toBeLessThan(10);
  });

  it("route: no signature header is a 401 before the body is read", async () => {
    const { POST } = await import("@/app/api/webhooks/billing/route");
    const req = new Request("http://x/api/webhooks/billing", { method: "POST", body: "{}" });
    const res = await POST(req as never);
    expect(res.status).toBe(401);
    expect(req.bodyUsed).toBe(false);
  });

  it("route: an oversized body is a 413", async () => {
    const { POST } = await import("@/app/api/webhooks/billing/route");
    const req = new Request("http://x/api/webhooks/billing", {
      method: "POST",
      body: "x".repeat(MAX_WEBHOOK_BODY_BYTES + 10),
      headers: { "paddle-signature": "ts=1;h1=abc" },
    });
    const res = await POST(req as never);
    expect(res.status).toBe(413);
  });

  it("route: a normal signed-looking body still reaches the handler (bad signature = 401)", async () => {
    const { POST } = await import("@/app/api/webhooks/billing/route");
    vi.stubEnv("PADDLE_WEBHOOK_SECRET", "test-secret");
    const req = new Request("http://x/api/webhooks/billing", {
      method: "POST",
      body: "{}",
      headers: { "paddle-signature": "ts=1;h1=abc" },
    });
    const res = await POST(req as never);
    expect(res.status).toBe(401);
    expect(req.bodyUsed).toBe(true);
    vi.unstubAllEnvs();
  });
});
