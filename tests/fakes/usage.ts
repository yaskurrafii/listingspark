import { FREE_DAILY_LIMIT, type Plan, type UsageResult, type UsageStore } from "@/lib/usage/types";

/** In-memory twin of the SQL consume_generation semantics (per UTC day). */
export function fakeUsageStore(opts: { plans?: Record<string, Plan>; now?: () => Date } = {}) {
  const plans = opts.plans ?? {};
  const used = new Map<string, number>();
  const now = opts.now ?? (() => new Date());
  const key = (u: string) => `${u}:${now().toISOString().slice(0, 10)}`;
  const result = (userId: string, allowed: boolean): UsageResult => {
    const plan = plans[userId] ?? "free";
    return { allowed, usedToday: used.get(key(userId)) ?? 0, dailyLimit: plan === "pro" ? null : FREE_DAILY_LIMIT, plan };
  };
  const store: UsageStore & { refunds: number } = {
    refunds: 0,
    async consume(userId) {
      const n = used.get(key(userId)) ?? 0;
      const plan = plans[userId] ?? "free";
      if (plan !== "pro" && n >= FREE_DAILY_LIMIT) return result(userId, false);
      used.set(key(userId), n + 1);
      return result(userId, true);
    },
    async refund(userId) {
      store.refunds++;
      used.set(key(userId), Math.max(0, (used.get(key(userId)) ?? 0) - 1));
    },
    async status(userId) {
      const n = used.get(key(userId)) ?? 0;
      return result(userId, (plans[userId] ?? "free") === "pro" || n < FREE_DAILY_LIMIT);
    },
  };
  return store;
}
