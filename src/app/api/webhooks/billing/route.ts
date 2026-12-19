import { NextResponse, type NextRequest } from "next/server";
import { webhookProvider } from "@/lib/billing/provider";
import { createSupabasePlanStore } from "@/lib/billing/supabase-plan-store";
import { handleBillingWebhook } from "@/lib/billing/webhook";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  // Raw text, never re-serialised JSON: the signature covers the exact bytes.
  const rawBody = await request.text();
  const admin = createSupabaseAdminClient();
  if (!admin) return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  try {
    const result = await handleBillingWebhook(rawBody, request.headers, {
      provider: webhookProvider,
      secret: webhookProvider.secret(),
      plans: createSupabasePlanStore(admin),
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    console.error(`${webhookProvider.name} webhook failed`, e);
    // 500 makes the provider retry later.
    return NextResponse.json({ ok: false, message: "Internal error" }, { status: 500 });
  }
}
