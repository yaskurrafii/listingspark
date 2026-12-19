export type Plan = "free" | "pro";

export const FREE_DAILY_LIMIT = 3;

export type UsageResult = {
  allowed: boolean;
  usedToday: number;
  /** null for Pro (unlimited). */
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
