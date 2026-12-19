import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Privacy Policy | ListingSpark",
  description: "What ListingSpark stores about you and who helps us run the service.",
};

const UPDATED = "19 December 2026";

export default function PrivacyPage() {
  return (
    <article className="wrap legal" aria-labelledby="privacy-title">
      <h1 id="privacy-title">Privacy Policy</h1>
      <p className="legal__updated">Last updated: {UPDATED}</p>

      <p>This page explains what ListingSpark keeps about you, why, and which companies help us run the service.</p>

      <h2>What we store</h2>
      <ul>
        <li>
          <strong>Your email address</strong>, so we can send you sign-in links and connect your account to your plan.
        </li>
        <li>
          <strong>How many listings you wrote each day</strong>, so we can apply the daily limit.
        </li>
        <li>
          <strong>Your plan and subscription status</strong> (Free or Pro), which Lemon Squeezy sends us when you
          subscribe, change or cancel.
        </li>
      </ul>
      <p>
        We do not save the product notes you type or the listing text we write. They pass through our server to the AI
        model and back to your browser. If you press the button before signing in, your notes are kept only in your own
        browser so they are still there after you sign in.
      </p>

      <h2>Who helps us run ListingSpark</h2>
      <ul>
        <li>
          <strong>Supabase</strong> stores your account, email address, plan and daily count, and sends the sign-in
          emails.
        </li>
        <li>
          <strong>Google (Gemini API)</strong> receives your product notes to write the listing text. Google handles
          that data under its own API terms.
        </li>
        <li>
          <strong>Lemon Squeezy</strong> is the merchant of record for Pro. It collects your payment details; we never
          see your card number.
        </li>
        <li>
          <strong>Cloudflare</strong> hosts the website and sees standard request data such as your IP address.
        </li>
      </ul>

      <h2>Cookies</h2>
      <p>
        We use cookies only to keep you signed in. We do not use advertising or tracking cookies.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask us, at the contact address below, to show you or delete the data we hold about you. Deleting your account ends any Pro access;
        cancel your subscription in Lemon Squeezy first so you are not charged again.
      </p>

      <h2>Changes</h2>
      <p>When we change this policy, we update the date at the top of this page.</p>

      <h2>Contact</h2>
      <p>Questions about these pages or your data: {CONTACT_EMAIL}</p>

      <p className="legal__more">
        See also our <Link href="/terms">Terms of Service</Link>.
      </p>
    </article>
  );
}
