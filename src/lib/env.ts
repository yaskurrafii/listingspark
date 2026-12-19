// NEXT_PUBLIC_* must be read with literal property access so Next can inline them.
function clean(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

export const publicEnv = {
  supabaseUrl: () => clean(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabasePublishableKey: () => clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  siteUrl: () => clean(process.env.NEXT_PUBLIC_SITE_URL),
  /** "production" only when set exactly; anything else uses the Paddle sandbox. */
  paddleEnv: (): "sandbox" | "production" =>
    clean(process.env.NEXT_PUBLIC_PADDLE_ENV) === "production" ? "production" : "sandbox",
  paddleClientToken: () => clean(process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN),
  paddleProPriceId: () => clean(process.env.NEXT_PUBLIC_PADDLE_PRICE_ID_PRO),
  turnstileSiteKey: () => clean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY),
};

export const serverEnv = {
  supabaseSecretKey: () => clean(process.env.SUPABASE_SECRET_KEY),
  geminiApiKey: () => clean(process.env.GEMINI_API_KEY),
  geminiModel: () => clean(process.env.GEMINI_MODEL),
  paddleWebhookSecret: () => clean(process.env.PADDLE_WEBHOOK_SECRET),
  turnstileSecretKey: () => clean(process.env.TURNSTILE_SECRET_KEY),
  /** Lower-case header a trusted reverse proxy sets to the client IP (e.g. "x-real-ip"). Unset = trust none. */
  trustedProxyIpHeader: () => {
    const v = clean(process.env.TRUSTED_PROXY_IP_HEADER)?.toLowerCase();
    return v && /^[a-z0-9-]{1,64}$/.test(v) ? v : undefined;
  },
  /** Positive integer, or undefined to use the default (GLOBAL_LOGIN_LIMIT). */
  loginGlobalLimitPerHour: () => {
    const n = Number(clean(process.env.LOGIN_GLOBAL_LIMIT_PER_HOUR));
    return Number.isInteger(n) && n > 0 ? n : undefined;
  },
  /** Positive integer, or undefined to use the default (PRO_DAILY_CAP). */
  proDailyCap: () => {
    const n = Number(clean(process.env.PRO_DAILY_CAP));
    return Number.isInteger(n) && n > 0 ? n : undefined;
  },
};
