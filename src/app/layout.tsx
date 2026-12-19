import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/supabase/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "ListingSpark: Etsy titles, tags and descriptions",
  description: "Describe your product and get an Etsy-ready title, 13 tags and a description.",
};

// Per-user content (signed-in state, usage): never prerender.
export const dynamic = "force-dynamic";

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <header className="border-b border-line">
          <nav className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3" aria-label="Main">
            <Link href="/" className="font-display text-xl font-bold text-ink no-underline">
              ListingSpark
            </Link>
            <div className="flex items-center gap-1 text-sm">
              <Link href="/pricing" className="rounded px-3 py-3 text-ink hover:bg-line/60">
                Pricing
              </Link>
              {user ? (
                <form action="/auth/signout" method="post">
                  <button type="submit" className="rounded px-3 py-3 text-ink hover:bg-line/60">
                    Sign out
                  </button>
                </form>
              ) : (
                <Link href="/login" className="rounded px-3 py-3 font-semibold text-accent hover:bg-line/60">
                  Sign in
                </Link>
              )}
            </div>
          </nav>
        </header>
        <main className="mx-auto max-w-3xl px-4 pb-16 pt-8">{children}</main>
        <footer className="border-t border-line">
          <p className="mx-auto max-w-3xl px-4 py-6 text-sm text-muted">
            ListingSpark is not affiliated with Etsy. Always review AI text before publishing.
          </p>
        </footer>
      </body>
    </html>
  );
}
