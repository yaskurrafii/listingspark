import { NextResponse, type NextRequest } from "next/server";
import { createGeminiAI } from "@/lib/ai/gemini";
import { AppError, MESSAGES } from "@/lib/errors";
import { serverEnv } from "@/lib/env";
import { errorResponse } from "@/lib/http";
import { createSupabaseLastResultStore } from "@/lib/listing/last-result";
import { parseProductInput } from "@/lib/listing/validate";
import { createSupabaseAdminClient, getCurrentUser } from "@/lib/supabase/server";
import { generateForUser } from "@/lib/usage/generate-for-user";
import { createSupabaseUsageStore } from "@/lib/usage/supabase-store";

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) throw new AppError("unauthenticated", MESSAGES.unauthenticated);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("bad_input", "Invalid request.");
    }
    const input = parseProductInput(body);

    const admin = createSupabaseAdminClient();
    if (!admin) throw new AppError("server_misconfigured", MESSAGES.serverMisconfigured);

    const result = await generateForUser({
      userId: user.id,
      input,
      usage: createSupabaseUsageStore(admin, undefined, serverEnv.proDailyCap()),
      ai: createGeminiAI({ apiKey: serverEnv.geminiApiKey(), model: serverEnv.geminiModel() }),
      lastResult: createSupabaseLastResultStore(admin),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return errorResponse(e);
  }
}
