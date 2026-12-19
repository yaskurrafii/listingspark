/** Runs the real login rate-limit migration on PGlite (Postgres in WASM). */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  LOGIN_MESSAGES,
  SHARED_IP_LIMIT,
  hmacHex,
  requestMagicLink,
  type LimitOutcome,
  type MagicLinkDeps,
} from "@/lib/auth/magic-link";

const MIGRATIONS = path.resolve(__dirname, "../supabase/migrations");
const T0 = "2026-12-19T10:00:00Z";
const E1 = "e".repeat(64);
const E2 = "f".repeat(64);
const IP1 = "a".repeat(64);
const IP2 = "b".repeat(64);

let db: PGlite;

async function attempt(email: string, ip: string | null, at = T0): Promise<string> {
  const r = await db.query<{ r: string }>(
    "select public.consume_login_attempt($1, $2, p_now => $3::timestamptz) as r",
    [email, ip, at],
  );
  return r.rows[0].r;
}

const plus = (minutes: number) => new Date(Date.parse(T0) + minutes * 60_000).toISOString();

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  `);
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(path.join(MIGRATIONS, f), "utf8"));
  }
}, 60000);

afterAll(async () => {
  await db?.close();
});

describe("consume_login_attempt (audit #4, real SQL)", () => {
  it("allows 3 emails per address in 15 minutes, then blocks", async () => {
    expect(await attempt(E1, IP1)).toBe("ok");
    expect(await attempt(E1, IP1, plus(1))).toBe("ok");
    expect(await attempt(E1, IP1, plus(2))).toBe("ok");
    expect(await attempt(E1, IP1, plus(3))).toBe("email");
    expect(await attempt(E1, IP1, plus(14))).toBe("email");
  });

  it("lets the address in again once the window has passed", async () => {
    expect(await attempt(E1, IP1, plus(15.5))).toBe("ok");
  });

  it("blocked tries are not stored, so they do not extend the wait", async () => {
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from public.login_attempts where kind = 'email' and key_hash = $1",
      [E1],
    );
    expect(r.rows[0].n).toBe(4);
  });

  it("allows 10 per IP per hour across different emails", async () => {
    for (let i = 0; i < 10; i++) {
      const email = i.toString(16).padStart(64, "0");
      expect(await attempt(email, IP2, plus(20 + i))).toBe("ok");
    }
    expect(await attempt(E2, IP2, plus(40))).toBe("ip");
    expect(await attempt(E2, IP2, plus(81))).toBe("ok");
  });

  it("honours a larger p_ip_limit for the shared unknown-IP bucket (audit v2 B4)", async () => {
    const shared = "9".repeat(64);
    const at = "2026-12-20T10:00:00Z";
    for (let i = 0; i < 60; i++) {
      const email = (1000 + i).toString(16).padStart(64, "0");
      const r = await db.query<{ r: string }>(
        "select public.consume_login_attempt($1, $2, p_ip_limit => 60, p_now => $3::timestamptz) as r",
        [email, shared, at],
      );
      expect(r.rows[0].r).toBe("ok");
    }
    const r = await db.query<{ r: string }>(
      "select public.consume_login_attempt($1, $2, p_ip_limit => 60, p_now => $3::timestamptz) as r",
      ["d".repeat(64), shared, at],
    );
    expect(r.rows[0].r).toBe("ip");
  });

  it("an attacker filling the shared unknown-IP bucket cannot lock everyone out (audit v3 C1, v4 D1)", async () => {
    const at = "2026-12-21T10:00:00Z";
    const limiter = async (emailHash: string, ipHash: string | null, sharedIp: boolean) => {
      const r = await db.query<{ r: string }>(
        "select public.consume_login_attempt($1, $2, p_ip_limit => $3, p_now => $4::timestamptz) as r",
        [emailHash, ipHash, sharedIp ? SHARED_IP_LIMIT : 10, at],
      );
      return r.rows[0].r as LimitOutcome;
    };
    const logs: string[] = [];
    const accounts = new Set(["victim@example.com"]);
    const sent: string[] = [];
    const deps: MagicLinkDeps = {
      // Like Supabase: createUser false + unknown address = error; addresses are case-insensitive.
      sendOtp: async (email, _r, createUser) => {
        const key = email.toLowerCase();
        if (!createUser && !accounts.has(key)) return { error: { status: 422, message: "Signups not allowed for otp" } };
        accounts.add(key);
        sent.push(key);
        return { error: null };
      },
      hash: (v) => hmacHex("c1-secret", v),
      limiter,
      verifyCaptcha: null,
      log: (m) => logs.push(m),
    };
    const send = (email: string) =>
      requestMagicLink({ email, next: "/", origin: "https://listingspark.test", ip: null, captchaToken: null }, deps);

    // Attacker: the first 60 new addresses fill the shared bucket; after that, Turnstile is
    // off, so no new address gets an email (audit v4 D1).
    for (let i = 0; i < SHARED_IP_LIMIT; i++) {
      expect((await send(`attacker${i}@example.com`)).status).toBe("sent");
    }
    for (let i = SHARED_IP_LIMIT; i < SHARED_IP_LIMIT + 25; i++) {
      // Same neutral reply as a real send, but no email and no account (audit v5 E2).
      expect((await send(`attacker${i}@example.com`)).status).toBe("sent");
    }
    expect(sent).toHaveLength(SHARED_IP_LIMIT);
    expect(logs.some((m) => m.includes("shared login bucket is full"))).toBe(true);

    // An existing user can still sign in (audit v3 C1).
    expect((await send("victim@example.com")).status).toBe("sent");
    // The per-address limit still applies after the bucket is full (3 per 15 minutes).
    expect((await send("Victim@example.com")).status).toBe("sent");
    expect((await send(" victim@example.com ")).status).toBe("sent");
    expect(await send("victim@example.com")).toEqual({ status: "error", message: LOGIN_MESSAGES.tooMany });
  });

  it("the global cap counts in one hour bucket and stores only a hash (audit v4 D1)", async () => {
    const at = "2026-12-22T10:00:00Z";
    const key = await hmacHex("d1-secret", "global:login");
    const count = async (limit: number, when = at) => {
      const r = await db.query<{ r: string }>(
        "select public.consume_login_attempt($1, p_email_limit => $2, p_email_window => '1 hour'::interval, p_now => $3::timestamptz) as r",
        [key, limit, when],
      );
      return r.rows[0].r === "ok";
    };
    for (let i = 0; i < 5; i++) expect(await count(5)).toBe(true);
    expect(await count(5)).toBe(false);
    expect(await count(5, "2026-12-22T11:00:01Z")).toBe(true);
  });

  it("works without an IP (email limit only)", async () => {
    const e = "c".repeat(64);
    expect(await attempt(e, null)).toBe("ok");
    expect(await attempt(e, null)).toBe("ok");
    expect(await attempt(e, null)).toBe("ok");
    expect(await attempt(e, null)).toBe("email");
  });

  it("rejects a missing or too short hash", async () => {
    await expect(attempt("", IP1)).rejects.toThrow(/email hash required/);
    await expect(attempt("plain@mail.com", IP1)).rejects.toThrow();
  });

  it("stores only hashes, never emails or IPs", async () => {
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from public.login_attempts where key_hash !~ '^[0-9a-f]{64}$'",
    );
    expect(r.rows[0].n).toBe(0);
  });

  it("deletes rows older than a day", async () => {
    expect(await attempt(E2, null, "2026-12-21T10:00:00Z")).toBe("ok");
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from public.login_attempts where attempted_at < '2026-12-20T10:00:00Z'",
    );
    expect(r.rows[0].n).toBe(0);
  });

  it("is callable by service_role only, and the table has RLS on", async () => {
    const grants = await db.query<{ grantee: string }>(
      `select grantee from information_schema.routine_privileges
        where routine_name = 'consume_login_attempt' and privilege_type = 'EXECUTE'`,
    );
    const who = grants.rows.map((g) => g.grantee);
    expect(who).toContain("service_role");
    expect(who).not.toContain("anon");
    expect(who).not.toContain("authenticated");
    expect(who).not.toContain("PUBLIC");
    const rls = await db.query<{ on: boolean }>(
      "select relrowsecurity as on from pg_class where relname = 'login_attempts'",
    );
    expect(rls.rows[0].on).toBe(true);
  });
});
