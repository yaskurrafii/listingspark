"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CONFIRM_CHECKS, CONFIRM_INTERVAL_MS, confirmMessage } from "@/lib/billing/checkout-notice";

/**
 * Shown on /pricing?checkout=success while the signed-in user is not Pro yet.
 * Each check re-renders the server page; once the webhook has made the user Pro,
 * the page replaces this component with the thank-you note.
 */
export function CheckoutConfirm() {
  const router = useRouter();
  const [checks, setChecks] = useState(0);

  useEffect(() => {
    if (checks >= CONFIRM_CHECKS) return;
    const timer = setTimeout(() => {
      router.refresh();
      setChecks((n) => n + 1);
    }, CONFIRM_INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [checks, router]);

  return (
    <p className="fine" role="status">
      {confirmMessage(checks)}
    </p>
  );
}
