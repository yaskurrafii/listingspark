"use server";

import { headers } from "next/headers";
import { publicEnv, serverEnv } from "@/lib/env";
import {
  clientIp,
  GLOBAL_LOGIN_LIMIT,
  hmacHex,
  isCloudflareWorkers,
  requestMagicLink,
  SHARED_IP_LIMIT,
  type LimitOutcome,
  type LoginState,
} from "@/lib/auth/magic-link";
import { turnstileConfig, verifyTurnstile } from "@/lib/auth/turnstile";
import { safeNext, siteOrigin } from "@/lib/site-url";
import { createSupabaseAdminClient, createSupabaseServerClient } from "@/lib/supabase/server";

export type { LoginState };

const LIMIT_OUTCOMES: readonly LimitOutcome[] = ["ok", "email", "ip"];

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const h = await headers();
  const origin = siteOrigin(null, h);
  if (!origin) console.error("NEXT_PUBLIC_SITE_URL is not set: magic-link sign-in is disabled in production.");

  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const secret = serverEnv.supabaseSecretKey();
  const captcha = turnstileConfig(publicEnv.turnstileSiteKey(), serverEnv.turnstileSecretKey());
  if (!admin || !secret) console.error("SUPABASE_SECRET_KEY is not set: sign-in rate limit is off.");
  const onCloudflare = isCloudflareWorkers();

  return requestMagicLink(
    {
      email: String(formData.get("email") ?? ""),
      next: safeNext(String(formData.get("next") ?? "/")),
      origin,
      ip: clientIp(h, { onCloudflare, trustedHeader: serverEnv.trustedProxyIpHeader() }),
      captchaToken: formData.get("cf-turnstile-response")?.toString() ?? null,
    },
    {
      sendOtp: supabase
        ? (email, redirectTo, createUser) =>
            supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: createUser } })
        : null,
      hash: (value) => hmacHex(secret ?? "", value),
      limiter:
        admin && secret
          ? async (emailHash, ipHash, sharedIp) => {
              const { data, error } = await admin.rpc("consume_login_attempt", {
                p_email_hash: emailHash,
                p_ip_hash: ipHash,
                ...(sharedIp ? { p_ip_limit: SHARED_IP_LIMIT } : {}),
              });
              if (error) throw new Error(error.message);
              if (!LIMIT_OUTCOMES.includes(data as LimitOutcome)) throw new Error("unexpected limiter result");
              return data as LimitOutcome;
            }
          : null,
      // Reuses the per-address bucket of consume_login_attempt with a fixed key, a one-hour
      // window and the global limit, so no new migration is needed.
      globalCounter:
        admin && secret
          ? async (keyHash, limit) => {
              const { data, error } = await admin.rpc("consume_login_attempt", {
                p_email_hash: keyHash,
                p_email_limit: limit,
                p_email_window: "1 hour",
              });
              if (error) throw new Error(error.message);
              if (data !== "ok" && data !== "email") throw new Error("unexpected limiter result");
              return data === "ok";
            }
          : null,
      globalLimit: serverEnv.loginGlobalLimitPerHour() ?? GLOBAL_LOGIN_LIMIT,
      requireCaptchaWhenIpUnknown: process.env.NODE_ENV === "production" && !onCloudflare,
      verifyCaptcha: captcha ? (token, ip) => verifyTurnstile(captcha.secretKey, token, ip) : null,
      log: (message) => console.error(message),
    },
  );
}
