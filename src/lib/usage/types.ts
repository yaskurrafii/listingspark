export type Plan = "free" | "pro";

export const FREE_DAILY_LIMIT = 3;
/** Silent fair-use cap for Pro ("unlimited" in the UI). Override with PRO_DAILY_CAP. */
export const PRO_DAILY_CAP = 200;

export type UsageResult = {
  allowed: boolean;
  usedToday: number;
  /** null for Pro (shown as unlimited; the fair-use cap stays server-side). */
  dailyLimit: number | null;
  plan: Plan;
};

/**
 * Server-side daily quota. Implementations must check-and-increment
 * atomically (see supabase/migrations: consume_generation).
 */
export interface UsageStore {
  consume(userId: string): Promise<UsageResult>;
  refund(userId: string): Promise<void>;
  status(userId: string): Promise<UsageResult>;
}
