import { NextResponse, type NextRequest } from "next/server";
import { webhookProvider } from "@/lib/billing/provider";
import { createSupabasePlanStore } from "@/lib/billing/supabase-plan-store";
import { handleBillingWebhook } from "@/lib/billing/webhook";
import { readBodyCapped } from "@/lib/read-body";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  // Cheap checks first: no signature header or an oversized body never gets buffered.
  if (!request.headers.get(webhookProvider.signatureHeader)) {
    return NextResponse.json({ ok: false, message: "Missing signature" }, { status: 401 });
  }
  // Raw text, never re-serialised JSON: the signature covers the exact bytes.
  const body = await readBodyCapped(request);
  if (!body.ok) return NextResponse.json({ ok: false, message: "Payload too large" }, { status: body.status });

  const admin = createSupabaseAdminClient();
  try {
    const result = await handleBillingWebhook(body.text, request.headers, {
      provider: webhookProvider,
      secret: webhookProvider.secret(),
      plans: admin ? createSupabasePlanStore(admin) : null,
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (e) {
    console.error(`${webhookProvider.name} webhook failed`, e);
    // 500 makes the provider retry later.
    return NextResponse.json({ ok: false, message: "Internal error" }, { status: 500 });
  }
}
