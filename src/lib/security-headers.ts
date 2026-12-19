// Imported by next.config.ts, so keep this file free of "@/" path aliases.

export type HeaderEntry = { key: string; value: string };

/**
 * A deliberately small CSP. It does not restrict scripts, frames or connections, so the
 * Paddle.js checkout overlay, Cloudflare Turnstile and Supabase keep working. It only
 * blocks clickjacking (frame-ancestors), <base> hijacking, plugins and cross-site form posts.
 */
export const CONTENT_SECURITY_POLICY = [
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

// Turns off browser features the app never uses. `payment` is left alone on purpose:
// the Paddle overlay may use the Payment Request API (Apple Pay / Google Pay).
export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), browsing-topics=()";

export const HSTS = "max-age=63072000; includeSubDomains";

export function securityHeaders(nodeEnv: string | undefined = process.env.NODE_ENV): HeaderEntry[] {
  const headers: HeaderEntry[] = [
    { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
  ];
  // Only over HTTPS in production; sending HSTS from http://localhost would be pointless at best.
  if (nodeEnv === "production") headers.push({ key: "Strict-Transport-Security", value: HSTS });
  return headers;
}
