export type AppErrorCode =
  | "unauthenticated"
  | "bad_input"
  | "limit_reached"
  | "ai_busy"
  | "ai_not_configured"
  | "ai_failed"
  | "server_misconfigured";

const STATUS: Record<AppErrorCode, number> = {
  unauthenticated: 401,
  bad_input: 400,
  limit_reached: 429,
  ai_busy: 503,
  ai_not_configured: 503,
  ai_failed: 502,
  server_misconfigured: 500,
};

export const MESSAGES = {
  unauthenticated: "Please sign in to generate a listing.",
  aiBusy: "Our AI is busy, try again in a few minutes.",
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
