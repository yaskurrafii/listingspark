import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { SiteNav } from "@/components/SiteNav";
import { getCurrentUser } from "@/lib/supabase/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "ListingSpark: Etsy title, 13 tags and description from your notes",
  description:
    "Describe your Etsy item in plain words. Get a title up to 140 characters, 13 tags and an English description to paste into your listing.",
};

// Per-user content (signed-in state, usage): never prerender.
export const dynamic = "force-dynamic";

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <header className="site-header">
          <div className="wrap">
            <Link className="wordmark" href="/" aria-label="ListingSpark home">
              <span className="wordmark__tag" aria-hidden="true" />
              ListingSpark
            </Link>
            <SiteNav signedIn={Boolean(user)} />
          </div>
        </header>
        <main id="main">{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <p>ListingSpark is an independent tool and is not made by or affiliated with Etsy, Inc.</p>
            <p>
              <Link href="/terms">Terms of Service</Link> · <Link href="/privacy">Privacy Policy</Link>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
