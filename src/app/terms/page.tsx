import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/contact";

export const metadata: Metadata = {
  title: "Terms of Service | ListingSpark",
  description: "The rules for using ListingSpark, the Etsy listing writer.",
};

const UPDATED = "19 December 2026";

export default function TermsPage() {
  return (
    <article className="wrap legal" aria-labelledby="terms-title">
      <h1 id="terms-title">Terms of Service</h1>
      <p className="legal__updated">Last updated: {UPDATED}</p>

      <p>
        These terms cover your use of ListingSpark, a website that writes Etsy listing titles, tags and descriptions
        from your product notes. By signing in or paying for Pro, you agree to them.
      </p>

      <h2>Your account</h2>
      <p>
        You sign in with a link sent to your email. Keep access to that email private, because anyone who can open it
        can use your account. One account is for one person or one shop.
      </p>

      <h2>Free and Pro plans</h2>
      <p>
        The Free plan includes 3 listings per day. The count resets at 00:00 UTC. Pro costs $9 per month and has no
        daily listing limit for normal shop use. To keep the service working for everyone, we may slow down or pause
        automated, scripted or abusive use.
      </p>

      <h2>Payments</h2>
      <p>
        Pro payments are handled by Lemon Squeezy, which is the merchant of record for your purchase. That means Lemon
        Squeezy charges your card, issues your receipt, handles sales tax, and processes refunds under its own terms.
        You can cancel any time; Pro stays active until the end of the period you already paid for.
      </p>

      <h2>The text we write for you</h2>
      <p>
        The text is written by an AI model. It can be wrong, for example about sizes, materials or care instructions.
        Read it and fix it before you publish. You may use the text for your listings and anywhere else you like. You
        are responsible for what you publish on Etsy, including following Etsy&apos;s rules.
      </p>

      <h2>What you may not do</h2>
      <ul>
        <li>Use ListingSpark to write listings for illegal items or items Etsy does not allow.</li>
        <li>Try to get around the daily limits, for example with many accounts or scripts.</li>
        <li>Attack, overload or reverse engineer the service.</li>
      </ul>

      <h2>Not affiliated with Etsy</h2>
      <p>ListingSpark is an independent tool. It is not made by, endorsed by or affiliated with Etsy, Inc.</p>

      <h2>No guarantees</h2>
      <p>
        We work to keep ListingSpark running, but we provide it &quot;as is&quot;. We do not promise that it will
        always be available or that your listings will rank or sell. As far as the law allows, our total liability to
        you is limited to the amount you paid us in the last 3 months.
      </p>

      <h2>Ending your use</h2>
      <p>
        You can stop using ListingSpark at any time. We may suspend accounts that break these terms. We may change
        these terms; when we do, we update the date at the top of this page.
      </p>

      <h2>Contact</h2>
      <p>Questions about these pages or your data: {CONTACT_EMAIL}</p>

      <p className="legal__more">
        See also our <Link href="/privacy">Privacy Policy</Link>.
      </p>
    </article>
  );
}
