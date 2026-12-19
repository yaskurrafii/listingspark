"use server";

import { headers } from "next/headers";
import { publicEnv, serverEnv } from "@/lib/env";
import {
  clientIp,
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

  return requestMagicLink(
    {
      email: String(formData.get("email") ?? ""),
      next: safeNext(String(formData.get("next") ?? "/")),
      origin,
      ip: clientIp(h, { onCloudflare: isCloudflareWorkers(), trustedHeader: serverEnv.trustedProxyIpHeader() }),
      captchaToken: formData.get("cf-turnstile-response")?.toString() ?? null,
    },
    {
      sendOtp: supabase
        ? (email, redirectTo) =>
            supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: true } })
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
      verifyCaptcha: captcha ? (token, ip) => verifyTurnstile(captcha.secretKey, token, ip) : null,
      log: (message) => console.error(message),
    },
  );
}
