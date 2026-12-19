/**
 * Runs the real migration SQL against PGlite (Postgres compiled to WASM).
 * This is NOT a local Supabase: auth.users / roles are minimal stubs.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS = path.resolve(__dirname, "../supabase/migrations");
const U1 = "11111111-1111-1111-1111-111111111111";
const U2 = "22222222-2222-2222-2222-222222222222";
const PRO = "33333333-3333-3333-3333-333333333333";
const DAY1 = "2026-12-19T10:00:00Z";

let db: PGlite;

type Row = { allowed: boolean; used_today: number; day_limit: number | null; user_plan: string };
async function consume(user: string, now = DAY1, proCap = 200): Promise<Row> {
  const r = await db.query<Row>("select * from public.consume_generation($1, 3, $3, $2)", [user, now, proCap]);
  return r.rows[0];
}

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
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}'), ('${PRO}');`);
  await db.exec(`update public.profiles set plan = 'pro' where id = '${PRO}';`);
}, 60000);

afterAll(async () => {
  await db?.close();
});

describe("consume_generation (real SQL on PGlite)", () => {
  it("creates a free profile for each new auth user", async () => {
    const r = await db.query<{ n: number }>("select count(*)::int as n from public.profiles where plan = 'free'");
    expect(r.rows[0].n).toBe(2);
  });

  it("allows 3 per UTC day and blocks the 4th", async () => {
    expect(await consume(U1)).toEqual({ allowed: true, used_today: 1, day_limit: 3, user_plan: "free" });
    expect((await consume(U1)).used_today).toBe(2);
    expect((await consume(U1)).used_today).toBe(3);
    expect(await consume(U1)).toEqual({ allowed: false, used_today: 3, day_limit: 3, user_plan: "free" });
    expect((await consume(U1)).allowed).toBe(false);
  });

  it("resets on the next UTC day", async () => {
    expect((await consume(U1, "2026-12-19T23:59:59Z")).allowed).toBe(false);
    expect(await consume(U1, "2026-12-20T00:00:01Z")).toMatchObject({ allowed: true, used_today: 1 });
  });

  it("Pro users are unlimited", async () => {
    for (let i = 1; i <= 8; i++) {
      expect(await consume(PRO)).toEqual({ allowed: true, used_today: i, day_limit: null, user_plan: "pro" });
    }
  });

  it("Pro has a silent daily cap (fair use) that resets the next UTC day", async () => {
    // PRO already used 8 today in the test above; a cap of 10 allows 2 more.
    expect((await consume(PRO, DAY1, 10)).allowed).toBe(true);
    expect(await consume(PRO, DAY1, 10)).toEqual({ allowed: true, used_today: 10, day_limit: null, user_plan: "pro" });
    expect(await consume(PRO, DAY1, 10)).toEqual({ allowed: false, used_today: 10, day_limit: null, user_plan: "pro" });
    expect((await consume(PRO, "2026-12-20T00:00:01Z", 10)).allowed).toBe(true);
  });

  it("the old 3-argument consume_generation is gone (no ambiguous overload)", async () => {
    const r = await db.query<{ n: number }>(
      "select count(*)::int as n from pg_proc where proname = 'consume_generation'",
    );
    expect(r.rows[0].n).toBe(1);
  });

  it("never exceeds the limit under many simultaneous calls", async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => consume(U2)));
    expect(results.filter((r) => r.allowed)).toHaveLength(3);
    const used = await db.query<{ used: number }>(
      "select used from public.daily_usage where user_id = $1 and day = '2026-12-19'",
      [U2],
    );
    expect(used.rows[0].used).toBe(3);
  });

  it("refund gives one generation back, and usage_status reports it", async () => {
    await db.query("select public.refund_generation($1, $2)", [U2, DAY1]);
    const s = await db.query<Row>("select * from public.usage_status($1, 3, $2)", [U2, DAY1]);
    expect(s.rows[0]).toEqual({ allowed: true, used_today: 2, day_limit: 3, user_plan: "free" });
    expect((await consume(U2)).allowed).toBe(true);
    expect((await consume(U2)).allowed).toBe(false);
  });

  it("end users (authenticated role) cannot call the quota functions", async () => {
    const r = await db.query<{ ok: boolean }>(
      "select has_function_privilege('authenticated', 'public.consume_generation(uuid, integer, integer, timestamptz)', 'execute') as ok",
    );
    expect(r.rows[0].ok).toBe(false);
    const s = await db.query<{ ok: boolean }>(
      "select has_function_privilege('service_role', 'public.consume_generation(uuid, integer, integer, timestamptz)', 'execute') as ok",
    );
    expect(s.rows[0].ok).toBe(true);
  });
});

describe("last_results table (real SQL on PGlite)", () => {
  it("keeps one row per user, overwritten by the newest result", async () => {
    const upsert = `insert into public.last_results (user_id, product, listing) values ($1, $2, $3)
      on conflict (user_id) do update set product = excluded.product, listing = excluded.listing, created_at = now()`;
    await db.query(upsert, [U1, "mug", JSON.stringify({ title: "A", tags: [], description: "d" })]);
    await db.query(upsert, [U1, "apron", JSON.stringify({ title: "B", tags: [], description: "d" })]);
    const r = await db.query<{ product: string; title: string }>(
      "select product, listing->>'title' as title from public.last_results where user_id = $1",
      [U1],
    );
    expect(r.rows).toEqual([{ product: "apron", title: "B" }]);
  });

  it("has row level security on, with a read-own policy and no write policies", async () => {
    const rls = await db.query<{ on: boolean }>(
      "select relrowsecurity as on from pg_class where oid = 'public.last_results'::regclass",
    );
    expect(rls.rows[0].on).toBe(true);
    const p = await db.query<{ cmd: string }>("select cmd from pg_policies where tablename = 'last_results'");
    expect(p.rows.map((x) => x.cmd)).toEqual(["SELECT"]);
  });
});
