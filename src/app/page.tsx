import { Generator } from "@/components/Generator";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";
import type { UsageResult } from "@/lib/usage/types";

export default async function HomePage() {
  const user = await getCurrentUser();
  let usage: UsageResult | null = null;
  const admin = user ? createSupabaseAdminClient() : null;
  if (user && admin) {
    try {
      usage = await createSupabaseUsageStore(admin).status(user.id);
    } catch {
      usage = null;
    }
  }

  return (
    <>
      <section className="mb-8">
        <h1 className="font-display text-3xl font-bold leading-tight sm:text-4xl">
          Write your Etsy listing in one go: title, 13 tags and description.
        </h1>
        <p className="mt-3 max-w-xl text-muted">
          Tell us what you made. You get a title under 140 characters, exactly 13 tags of up to 20
          characters each, and a description ready to paste into Etsy.
        </p>
        <p className="mt-2 text-sm text-muted">Free: 3 listings a day. Pro: unlimited for $9/month.</p>
      </section>
      <Generator signedIn={Boolean(user)} email={user?.email ?? null} initialUsage={usage} />
    </>
  );
}
