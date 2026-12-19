import type { Metadata } from "next";
import Link from "next/link";
import { UpgradeButton } from "@/components/UpgradeButton";
import { CheckoutConfirm } from "@/components/CheckoutConfirm";
import { THANKS_MESSAGE, checkoutNotice } from "@/lib/billing/checkout-notice";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";
import type { Plan } from "@/lib/usage/types";

export const metadata: Metadata = {
  title: "Pricing: Free or Pro | ListingSpark",
  description: "Free: 3 Etsy listings a day. Pro: no daily limit for $9 per month.",
};

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ already?: string; checkout?: string }>;
}) {
  const { already, checkout } = await searchParams;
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
  const isPro = plan === "pro" || already === "pro";
  const notice = checkoutNotice({ checkout, signedIn: Boolean(user), plan });

  return (
    <>
      <div className="wrap">
        <section className="pricing-intro" aria-labelledby="page-title">
          <h1 id="page-title">Three free listings a day, or no limit for $9 a month</h1>
          <p>
            Both plans write the same title, 13 tags and description. Pro only removes the daily limit, for days when
            you list a whole batch.
          </p>
        </section>

        <section className="plans" id="compare" aria-label="Plans">
          <article className="plan" aria-labelledby="free-name">
            <h2 className="plan__name" id="free-name">
              Free
            </h2>
            <p className="plan__price">
              <span className="plan__amount">$0</span>
            </p>
            <p className="plan__for">For trying ListingSpark, or shops that add a few items a week.</p>
            <ul>
              <li>3 listings per day, back at 00:00 UTC</li>
              <li>Title, 13 tags and description</li>
              <li>Copy buttons for each part</li>
              <li className="no">More than 3 listings in one day</li>
            </ul>
            <Link className="btn btn-secondary btn-block" href="/">
              Write a free listing
            </Link>
          </article>

          <article className="plan plan--pro" aria-labelledby="pro-name">
            <h2 className="plan__name" id="pro-name">
              Pro
            </h2>
            <p className="plan__price">
              <span className="plan__amount">$9</span>
              <span className="plan__per">per month, USD</span>
            </p>
            <p className="plan__for">For sellers who list or refresh many items at once.</p>
            <ul>
              <li>No daily limit on listings</li>
              <li>Title, 13 tags and description</li>
              <li>Copy buttons for each part</li>
              <li>Cancel any time from your billing page</li>
            </ul>
            {isPro ? (
              <p className="status-note" role="status">
                You are on Pro. There is no daily limit on your listings.
              </p>
            ) : (
              <UpgradeButton className="btn btn-primary btn-block btn-lg">Upgrade to Pro for $9/month</UpgradeButton>
            )}
            {notice === "thanks" && (
              <p className="status-note" role="status">
                {THANKS_MESSAGE}
              </p>
            )}
            {notice === "confirming" && <CheckoutConfirm />}
            <p className="fine">
              Payment is handled by Paddle. Prices may show in your local currency at checkout.
              {!user && !isPro && " You sign in with your email first, so Pro is added to your account."}
            </p>
          </article>
        </section>
      </div>

      <section className="faq" aria-labelledby="faq-title">
        <div className="wrap">
          <h2 id="faq-title">Questions about the limit and billing</h2>
          <details>
            <summary>When do my 3 free listings come back?</summary>
            <p>Every day at 00:00 UTC. The form shows how many you have left today.</p>
          </details>
          <details>
            <summary>Does a failed try use one of my free listings?</summary>
            <p>No. If the AI service is down or out of capacity, the try is not counted.</p>
          </details>
          <details>
            <summary>Who takes my payment for Pro?</summary>
            <p>
              Paddle processes the payment and sends your receipt. ListingSpark does not see or store your card
              number.
            </p>
          </details>
          <details>
            <summary>Can it write the description in my language?</summary>
            <p>
              No. You can write your notes in simple English, and the title, tags and description always come out in
              English.
            </p>
          </details>
        </div>
      </section>
    </>
  );
}
