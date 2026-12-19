"use client";

import { useState, type ReactNode } from "react";
import { checkoutReady, openCheckout } from "@/lib/billing/checkout";
import type { CheckoutCustomer } from "@/lib/billing/types";

type CheckoutInfo = { code: "ok"; customer: CheckoutCustomer } | { code: "already_pro" } | { code: "unauthenticated" };

export function UpgradeButton({ className, children }: { className: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function upgrade() {
    setBusy(true);
    setFailed(false);
    try {
      const res = await fetch("/api/checkout", { cache: "no-store" });
      const info = (await res.json()) as CheckoutInfo;
      if (info.code === "unauthenticated") {
        window.location.assign("/login?next=/pricing");
        return;
      }
      if (info.code === "already_pro") {
        // Reload: the server reads the plan from the database and shows the Pro state.
        window.location.assign("/pricing");
        return;
      }
      if (!checkoutReady()) throw new Error("checkout not configured");
      await openCheckout(info.customer, `${window.location.origin}/pricing?checkout=success`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={upgrade} disabled={busy} aria-busy={busy}>
        {children}
      </button>
      {failed && (
        <p className="status-note status-note--error" role="alert">
          Checkout is not available right now. Please try again later.
        </p>
      )}
    </>
  );
}
