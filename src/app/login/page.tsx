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
    <div className="max-w-md">
      <h1 className="font-display text-3xl font-bold">Sign in</h1>
      <p className="mt-2 text-muted">Enter your email and we&apos;ll send you a link. No password needed.</p>
      {error === "link" && (
        <p role="alert" className="mt-4 rounded border border-accent/40 bg-warn-bg p-3 font-semibold text-accent-dark">
          That sign-in link has expired or was already used. Request a new one below.
        </p>
      )}
      <div className="mt-6">
        <LoginForm next={safeNext(next)} />
      </div>
    </div>
  );
}
