import { Generator } from "@/components/Generator";
import { createSupabaseLastResultStore, type LastResult } from "@/lib/listing/last-result";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";
import type { UsageResult } from "@/lib/usage/types";

export default async function HomePage() {
  const user = await getCurrentUser();
  let usage: UsageResult | null = null;
  let lastResult: LastResult | null = null;
  const admin = user ? createSupabaseAdminClient() : null;
  if (user && admin) {
    try {
      usage = await createSupabaseUsageStore(admin).status(user.id);
    } catch {
      usage = null;
    }
    try {
      lastResult = await createSupabaseLastResultStore(admin).load(user.id);
    } catch {
      // Not migrated yet, or the database is down: the page still works, just without the saved result.
      lastResult = null;
    }
  }

  return (
    <>
      <div className="wrap">
        <section className="intro" aria-labelledby="page-title">
          <h1 id="page-title">Turn your product notes into an Etsy title, 13 tags and a description</h1>
          <p className="intro__lede">
            Write what you know about the item, in simple English or short notes. You get text that fits Etsy&apos;s
            limits, ready to copy into your listing.
          </p>
        </section>
        <Generator signedIn={Boolean(user)} initialUsage={usage} lastResult={lastResult} />
      </div>

      <section className="limits" aria-labelledby="limits-title">
        <div className="wrap">
          <h2 id="limits-title">The Etsy limits every result follows</h2>
          <dl>
            <div>
              <dt>Title: 140 characters or fewer</dt>
              <dd>The counter next to the title shows how many characters are used.</dd>
            </div>
            <div>
              <dt>Tags: exactly 13, each up to 20 characters</dt>
              <dd>Etsy gives every listing 13 tag slots. Empty slots are lost search words.</dd>
            </div>
            <div>
              <dt>Description: plain English</dt>
              <dd>Short sentences and a details list. Check sizes and materials before you publish.</dd>
            </div>
          </dl>
        </div>
      </section>
    </>
  );
}
