import type { Metadata } from "next";
import Link from "next/link";
import { parseOtpType, parseTokenHash } from "@/lib/auth/otp-confirm";
import { safeNext } from "@/lib/site-url";

export const metadata: Metadata = { title: "Confirm sign-in | ListingSpark", robots: { index: false } };

// Opening a token_hash link lands here instead of signing in straight away, so a link
// someone else sent you cannot silently put you into their account.
export default async function ConfirmSignInPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const params = await searchParams;
  const tokenHash = parseTokenHash(params.token_hash);
  const type = parseOtpType(params.type);
  const next = safeNext(params.next);

  return (
    <div className="wrap">
      <section className="login" aria-labelledby="page-title">
        <h1 id="page-title">Continue signing in?</h1>
        {tokenHash && type ? (
          <>
            <p className="intro__lede">
              Only continue if you asked for this sign-in link yourself, on this device. If someone sent you this link,
              close this page.
            </p>
            <div className="panel">
              <form method="post" action="/auth/callback" className="signin">
                <input type="hidden" name="token_hash" value={tokenHash} />
                <input type="hidden" name="type" value={type} />
                <input type="hidden" name="next" value={next} />
                <button className="btn btn-primary btn-lg btn-block" type="submit">
                  Yes, sign me in
                </button>
              </form>
              <p className="intro__lede">
                <Link href="/">No, take me to the home page</Link>
              </p>
            </div>
          </>
        ) : (
          <p className="status-note status-note--error" role="alert">
            This sign-in link is not valid. <Link href="/login">Ask for a new one</Link>.
          </p>
        )}
      </section>
    </div>
  );
}
