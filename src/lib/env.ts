// NEXT_PUBLIC_* must be read with literal property access so Next can inline them.
function clean(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

export const publicEnv = {
  supabaseUrl: () => clean(process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabasePublishableKey: () => clean(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  siteUrl: () => clean(process.env.NEXT_PUBLIC_SITE_URL),
};

export const serverEnv = {
  supabaseSecretKey: () => clean(process.env.SUPABASE_SECRET_KEY),
  geminiApiKey: () => clean(process.env.GEMINI_API_KEY),
  geminiModel: () => clean(process.env.GEMINI_MODEL),
  lemonCheckoutUrl: () => clean(process.env.LEMONSQUEEZY_CHECKOUT_URL),
  lemonWebhookSecret: () => clean(process.env.LEMONSQUEEZY_WEBHOOK_SECRET),
};
