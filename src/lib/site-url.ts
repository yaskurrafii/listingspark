import { publicEnv } from "@/lib/env";

/**
 * Public origin used to build absolute links (e.g. the magic-link redirect).
 * In production NEXT_PUBLIC_SITE_URL is required: the Host header is attacker-controlled,
 * so it is only trusted in development. Returns null when no safe origin is known.
 */
export function siteOrigin(
  requestUrl: string | URL | null,
  headers?: Headers,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): string | null {
  const configured = publicEnv.siteUrl();
  if (configured) return configured.replace(/\/+$/, "");
  if (nodeEnv === "production") return null;
  if (requestUrl) return new URL(requestUrl).origin;
  const host = headers?.get("x-forwarded-host") ?? headers?.get("host") ?? "localhost:3000";
  const proto = headers?.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

// Control characters (incl. tab/newline) and backslashes: browsers strip or normalise
// these, which turns "/\evil.com" or "/\t/evil.com" into a protocol-relative URL.
const UNSAFE_CHARS = /[\x00-\x1f\x7f\\]/;
const PROBE_ORIGIN = "http://same-origin.invalid";

function isSafePath(value: string): boolean {
  return value.startsWith("/") && !value.startsWith("//") && !UNSAFE_CHARS.test(value);
}

/**
 * Returns `next` only if it is a same-origin relative path, otherwise `fallback`.
 * Rejects "//host", "/\host", schemes, control characters and their percent-encoded forms.
 */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return fallback;
  if (!isSafePath(next)) return fallback;

  // Check decoded forms too (a few rounds), in case a later step decodes the value again.
  let decoded = next;
  for (let round = 0; round < 3; round++) {
    let nextRound: string;
    try {
      nextRound = decodeURIComponent(decoded);
    } catch {
      return fallback;
    }
    if (!isSafePath(nextRound)) return fallback;
    if (nextRound === decoded) break;
    decoded = nextRound;
  }

  let url: URL;
  try {
    url = new URL(next, PROBE_ORIGIN);
  } catch {
    return fallback;
  }
  if (url.origin !== PROBE_ORIGIN) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
