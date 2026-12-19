"use server";

import { headers } from "next/headers";
import { safeNext, siteOrigin } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const next = safeNext(String(formData.get("next") ?? "/"));
  if (!EMAIL.test(email)) return { status: "error", message: "Please enter a valid email address." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "error", message: "Sign-in is not set up yet on this server. Please try again later." };

  const origin = siteOrigin(null, await headers());
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`, shouldCreateUser: true },
  });
  if (error) {
    const busy = error.status === 429 || /rate limit/i.test(error.message);
    return {
      status: "error",
      message: busy
        ? "Too many sign-in emails were sent. Please wait a few minutes and try again."
        : "We couldn't send the sign-in email. Please try again.",
    };
  }
  return { status: "sent", message: `Check ${email} for your sign-in link. It may take a minute.` };
}
