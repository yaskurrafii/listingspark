import { FREE_DAILY_LIMIT, PRO_DAILY_CAP, type Plan, type UsageResult, type UsageStore } from "@/lib/usage/types";

/** In-memory twin of the SQL consume_generation semantics (per UTC day). */
export function fakeUsageStore(opts: { plans?: Record<string, Plan>; now?: () => Date; proCap?: number } = {}) {
  const plans = opts.plans ?? {};
  const proCap = opts.proCap ?? PRO_DAILY_CAP;
  const used = new Map<string, number>();
  const now = opts.now ?? (() => new Date());
  const key = (u: string) => `${u}:${now().toISOString().slice(0, 10)}`;
  const planOf = (u: string) => plans[u] ?? "free";
  const capOf = (u: string) => (planOf(u) === "pro" ? proCap : FREE_DAILY_LIMIT);
  const result = (userId: string, allowed: boolean): UsageResult => {
    const plan = planOf(userId);
    return { allowed, usedToday: used.get(key(userId)) ?? 0, dailyLimit: plan === "pro" ? null : FREE_DAILY_LIMIT, plan };
  };
  const store: UsageStore & { refunds: number } = {
    refunds: 0,
    async consume(userId) {
      const n = used.get(key(userId)) ?? 0;
      if (n >= capOf(userId)) return result(userId, false);
      used.set(key(userId), n + 1);
      return result(userId, true);
    },
    async refund(userId) {
      store.refunds++;
      used.set(key(userId), Math.max(0, (used.get(key(userId)) ?? 0) - 1));
    },
    async status(userId) {
      const n = used.get(key(userId)) ?? 0;
      return result(userId, n < capOf(userId));
    },
  };
  return store;
}
