import { NextResponse, type NextRequest } from "next/server";
import { buildCheckoutUrl } from "@/lib/billing/checkout";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";

export async function GET(request: NextRequest) {
  const back = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);

  const user = await getCurrentUser();
  if (!user) return back("/login?next=/pricing");

  const checkoutUrl = serverEnv.lemonCheckoutUrl();
  if (!checkoutUrl) return back("/pricing?error=checkout_unavailable");

  const admin = createSupabaseAdminClient();
  if (admin) {
    try {
      const status = await createSupabaseUsageStore(admin).status(user.id);
      if (status.plan === "pro") return back("/pricing?already=pro");
    } catch {
      // If we can't read the plan, still let the user reach checkout.
    }
  }
  return NextResponse.redirect(buildCheckoutUrl(checkoutUrl, user.id, user.email), 303);
}
