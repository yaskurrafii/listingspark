import { NextResponse } from "next/server";
import { AppError, MESSAGES, isAppError } from "@/lib/errors";

export function errorResponse(e: unknown): NextResponse {
  if (isAppError(e)) {
    return NextResponse.json({ ok: false, code: e.code, message: e.message }, { status: e.status });
  }
  console.error("Unexpected error", e);
  const fallback = new AppError("server_misconfigured", MESSAGES.serverMisconfigured);
  return NextResponse.json({ ok: false, code: fallback.code, message: fallback.message }, { status: 500 });
}
