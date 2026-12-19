import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found | ListingSpark",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <div className="wrap">
      <section className="intro" aria-labelledby="page-title">
        <h1 id="page-title">We could not find that page</h1>
        <p className="intro__lede">
          The link may be old or mistyped. Nothing was used from your free listings for today.
        </p>
        <p className="intro__lede">
          <Link className="btn btn-primary btn-lg" href="/">
            Back to ListingSpark
          </Link>
        </p>
      </section>
    </div>
  );
}
