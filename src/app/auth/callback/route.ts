import { NextResponse, type NextRequest } from "next/server";
import { isSameOriginPost, parseOtpType, parseTokenHash } from "@/lib/auth/otp-confirm";
import { safeNext, siteOrigin } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function redirect(path: string, request: NextRequest) {
  // 303 so the browser follows a POST with a GET.
  return NextResponse.redirect(new URL(path, request.url), 303);
}

/**
 * Magic-link landing.
 * - ?code= (PKCE, the default Supabase link): exchanged here. The code only works in the
 *   browser that asked for the link, because the verifier lives in that browser's cookie.
 * - ?token_hash=&type=: never verified on GET (login CSRF). The user is sent to a
 *   confirmation page that POSTs back here.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const next = safeNext(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = parseTokenHash(searchParams.get("token_hash"));
  const type = parseOtpType(searchParams.get("type"));

  if (code) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return redirect(next, request);
    }
    return redirect("/login?error=link", request);
  }

  if (tokenHash && type) {
    const confirm = new URLSearchParams({ token_hash: tokenHash, type, next });
    return redirect(`/auth/confirm?${confirm.toString()}`, request);
  }
  return redirect("/login?error=link", request);
}

/** Confirmation form target: verifies the token_hash only for a same-origin POST. */
export async function POST(request: NextRequest) {
  const expected = siteOrigin(request.url, request.headers) ?? new URL(request.url).origin;
  if (!isSameOriginPost(request.headers, expected)) {
    return new NextResponse("Sign-in must be confirmed from the ListingSpark page.", { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return redirect("/login?error=link", request);
  }
  const tokenHash = parseTokenHash(form.get("token_hash"));
  const type = parseOtpType(form.get("type"));
  const next = safeNext(form.get("next")?.toString());
  if (!tokenHash || !type) return redirect("/login?error=link", request);

  const supabase = await createSupabaseServerClient();
  if (supabase) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return redirect(next, request);
  }
  return redirect("/login?error=link", request);
}
