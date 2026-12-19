import type { Metadata } from "next";
import Link from "next/link";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";
import type { Plan } from "@/lib/usage/types";

export const metadata: Metadata = { title: "Pricing | ListingSpark" };

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; already?: string }>;
}) {
  const { error, already } = await searchParams;
  const user = await getCurrentUser();
  let plan: Plan | null = null;
  const admin = user ? createSupabaseAdminClient() : null;
  if (user && admin) {
    try {
      plan = (await createSupabaseUsageStore(admin).status(user.id)).plan;
    } catch {
      plan = null;
    }
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-bold">Pricing</h1>
      <p className="mt-2 text-muted">Every listing follows Etsy&apos;s limits: title up to 140 characters, 13 tags of up to 20 characters.</p>

      {error === "checkout_unavailable" && (
        <p role="alert" className="mt-4 rounded border border-accent/40 bg-warn-bg p-3 font-semibold text-accent-dark">
          Checkout isn&apos;t available right now. Please try again later.
        </p>
      )}
      {(already === "pro" || plan === "pro") && (
        <p role="status" className="mt-4 rounded border border-line bg-white p-3 font-semibold text-good">
          You&apos;re on Pro. Enjoy unlimited listings.
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <section className="rounded-lg border border-line bg-white/60 p-5" aria-labelledby="free-plan">
          <h2 id="free-plan" className="text-xl font-bold">Free</h2>
          <p className="mt-1 font-display text-3xl">$0</p>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-muted">
            <li>3 listings per day (resets 00:00 UTC)</li>
            <li>Title, 13 tags and description</li>
          </ul>
          <Link href="/" className="mt-5 inline-flex min-h-11 items-center rounded border border-ink px-4 font-semibold hover:bg-line/60">
            Write a free listing
          </Link>
        </section>

        <section className="rounded-lg border-2 border-accent bg-white p-5" aria-labelledby="pro-plan">
          <h2 id="pro-plan" className="text-xl font-bold">Pro</h2>
          <p className="mt-1 font-display text-3xl">
            $9<span className="text-base text-muted">/month</span>
          </p>
          <ul className="mt-4 list-disc space-y-1 pl-5 text-muted">
            <li>Unlimited listings</li>
            <li>Cancel any time from your Lemon Squeezy receipt email</li>
          </ul>
          {plan === "pro" ? (
            <p className="mt-5 font-semibold text-good">Your current plan</p>
          ) : user ? (
            <a href="/api/checkout" className="mt-5 inline-flex min-h-11 items-center rounded bg-accent px-4 font-semibold text-white hover:bg-accent-dark">
              Upgrade to Pro
            </a>
          ) : (
            <Link href="/login?next=/pricing" className="mt-5 inline-flex min-h-11 items-center rounded bg-accent px-4 font-semibold text-white hover:bg-accent-dark">
              Sign in to upgrade
            </Link>
          )}
        </section>
      </div>
      <p className="mt-4 text-sm text-muted">Payments are handled by Lemon Squeezy. After paying, Pro turns on within a minute.</p>
    </div>
  );
}
