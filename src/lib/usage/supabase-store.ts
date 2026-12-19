import type { SupabaseClient } from "@supabase/supabase-js";
import { AppError, MESSAGES } from "@/lib/errors";
import { FREE_DAILY_LIMIT, PRO_DAILY_CAP, type Plan, type UsageResult, type UsageStore } from "./types";

type Row = { allowed: boolean; used_today: number; day_limit: number | null; user_plan: string };

function toResult(data: unknown): UsageResult {
  const row = (Array.isArray(data) ? data[0] : data) as Row | undefined;
  if (!row) throw new AppError("server_misconfigured", MESSAGES.serverMisconfigured);
  return {
    allowed: row.allowed,
    usedToday: row.used_today,
    dailyLimit: row.day_limit,
    plan: (row.user_plan === "pro" ? "pro" : "free") as Plan,
  };
}

/** Uses the service-role client: these RPCs are not executable by end users. */
export function createSupabaseUsageStore(
  admin: SupabaseClient,
  limit = FREE_DAILY_LIMIT,
  proCap = PRO_DAILY_CAP,
): UsageStore {
  async function call(fn: string, userId: string, extra: Record<string, unknown> = {}) {
    const { data, error } = await admin.rpc(fn, { p_user_id: userId, ...extra });
    if (error) throw new AppError("server_misconfigured", MESSAGES.serverMisconfigured, { cause: error });
    return data;
  }
  return {
    async consume(userId) {
      return toResult(await call("consume_generation", userId, { p_limit: limit, p_pro_limit: proCap }));
    },
    async refund(userId) {
      await call("refund_generation", userId);
    },
    async status(userId) {
      return toResult(await call("usage_status", userId, { p_limit: limit }));
    },
  };
}
