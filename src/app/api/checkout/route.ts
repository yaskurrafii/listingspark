import { NextResponse } from "next/server";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";

/**
 * Who is about to pay. The browser passes this to the provider's checkout so the
 * webhook can find the user again. Provider-neutral.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ code: "unauthenticated" }, { status: 401 });

  const admin = createSupabaseAdminClient();
  if (admin) {
    try {
      const status = await createSupabaseUsageStore(admin).status(user.id);
      if (status.plan === "pro") return NextResponse.json({ code: "already_pro" });
    } catch {
      // If we can't read the plan, still let the user reach checkout.
    }
  }
  return NextResponse.json({ code: "ok", customer: { userId: user.id, email: user.email ?? null } });
}
