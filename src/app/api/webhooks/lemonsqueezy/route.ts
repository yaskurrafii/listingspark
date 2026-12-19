import { NextResponse, type NextRequest } from "next/server";
import { createSupabasePlanStore } from "@/lib/billing/supabase-plan-store";
import { handleLemonWebhook } from "@/lib/billing/webhook";
import { serverEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  try {
    const result = await handleLemonWebhook(rawBody, request.headers.get("x-signature"), {
      secret: serverEnv.lemonWebhookSecret(),
      plans: createSupabasePlanStore(admin),
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    console.error("Lemon Squeezy webhook failed", e);
    // 500 makes Lemon Squeezy retry later.
    return NextResponse.json({ ok: false, message: "Internal error" }, { status: 500 });
  }
}
