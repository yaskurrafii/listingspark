// Shared by the Edge middleware and the server client: no "server-only" or Node imports here.

/** Sign-in lasts at most 30 days without activity (@supabase/ssr defaults to 400). */
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

type CookieOptions = { maxAge?: number; httpOnly?: boolean; [key: string]: unknown };

/**
 * @supabase/ssr forces maxAge to 400 days even when cookieOptions.maxAge is set, so the cap is
 * applied where the cookies are written. A maxAge of 0 (sign-out / delete) is kept as is.
 * httpOnly: no browser code reads the session; the app only uses Supabase on the server.
 */
export function hardenSessionCookie<T extends CookieOptions>(options: T | undefined): T {
  const out = { ...(options ?? {}) } as T;
  if (typeof out.maxAge !== "number" || out.maxAge > SESSION_MAX_AGE_SECONDS) {
    (out as CookieOptions).maxAge = SESSION_MAX_AGE_SECONDS;
  }
  (out as CookieOptions).httpOnly = true;
  return out;
}
