import type { Metadata } from "next";
import { safeNext } from "@/lib/site-url";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in | ListingSpark" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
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
          <LoginForm next={safeNext(next)} />
        </div>
      </section>
    </div>
  );
}
