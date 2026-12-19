export type AppErrorCode =
  | "unauthenticated"
  | "bad_input"
  | "limit_reached"
  | "daily_cap"
  | "ai_busy"
  | "ai_quota"
  | "ai_not_configured"
  | "ai_failed"
  | "server_misconfigured";

const STATUS: Record<AppErrorCode, number> = {
  unauthenticated: 401,
  bad_input: 400,
  limit_reached: 429,
  daily_cap: 429,
  ai_busy: 503,
  ai_quota: 503,
  ai_not_configured: 503,
  ai_failed: 502,
  server_misconfigured: 500,
};

export const MESSAGES = {
  unauthenticated: "Please sign in to generate a listing.",
  dailyCap: "You have written a lot of listings today. Please try again tomorrow, after 00:00 UTC.",
  aiBusy: "Our AI is busy, try again in a few minutes.",
  aiQuota: "ListingSpark is out of AI capacity for today. Please come back after 00:00 UTC.",
  aiNotConfigured: "Our AI isn't set up yet. Please try again later.",
  aiFailed: "We couldn't build a complete listing this time. Please try again.",
  serverMisconfigured: "Something is misconfigured on our side. Please try again later.",
  limitReached: (limit: number) =>
    `Daily limit reached (${limit}/${limit}). Upgrade to Pro for unlimited.`,
} as const;

/** An error whose message is safe to show to the user. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly status: number;
  constructor(code: AppErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS[code];
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}
