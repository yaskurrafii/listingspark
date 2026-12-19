"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteNav({ signedIn }: { signedIn: boolean }) {
  const path = usePathname();
  const current = (href: string) => (path === href ? "page" : undefined);
  return (
    <nav className="site-nav" aria-label="Main">
      <Link href="/" aria-current={current("/")}>
        Write a listing
      </Link>
      <Link href="/pricing" aria-current={current("/pricing")}>
        Pricing
      </Link>
      {signedIn ? (
        <form action="/auth/signout" method="post">
          <button type="submit">Sign out</button>
        </form>
      ) : (
        <Link href="/login" aria-current={current("/login")}>
          Sign in
        </Link>
      )}
    </nav>
  );
}
