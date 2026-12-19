import type { Metadata } from "next";
import { publicEnv, serverEnv } from "@/lib/env";
import { turnstileConfig } from "@/lib/auth/turnstile";
import { safeNext } from "@/lib/site-url";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in | ListingSpark" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  // Show the Turnstile widget only when the server can also verify it.
  const turnstileSiteKey = turnstileConfig(publicEnv.turnstileSiteKey(), serverEnv.turnstileSecretKey())?.siteKey;
  return (
    <div className="wrap">
      <section className="login" aria-labelledby="page-title">
        <h1 id="page-title">Sign in to write your listings</h1>
        <p className="intro__lede">
          Enter your email and we send you a sign-in link. There is no password. Free accounts get 3 listings every day.
        </p>
        {error === "link" && (
          <p className="status-note status-note--error" role="alert">
            That sign-in link has expired or was already used. Ask for a new one below.
          </p>
        )}
        <div className="panel">
          <LoginForm next={safeNext(next)} turnstileSiteKey={turnstileSiteKey} />
        </div>
      </section>
    </div>
  );
}
