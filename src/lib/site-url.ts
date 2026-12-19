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
const DECODE_ROUNDS = 3;

/**
 * Parses one candidate the way a browser would and returns the normalised
 * path+query+hash, or null if it could leave our origin. The check runs on the
 * parsed result, because dot segments ("/..//evil", "/%2e%2e//evil") only turn
 * into "//evil" after normalisation.
 */
function sameOriginPath(candidate: string): string | null {
  if (!candidate.startsWith("/") || candidate.startsWith("//") || UNSAFE_CHARS.test(candidate)) return null;
  let url: URL;
  try {
    url = new URL(candidate, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN) return null;
  if (url.pathname.startsWith("//") || url.pathname.startsWith("/\\")) return null;
  const out = `${url.pathname}${url.search}${url.hash}`;
  if (out.startsWith("//") || UNSAFE_CHARS.test(out)) return null;
  return out;
}

/**
 * Returns `next` only if it is a same-origin relative path, otherwise `fallback`.
 * The raw value and up to three percent-decoded forms must all stay on our origin
 * (after URL normalisation), in case a later step decodes the value again.
 * The return value is rebuilt from the parsed URL, never the raw input.
 */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 2048) return fallback;

  const result = sameOriginPath(next);
  if (result === null) return fallback;

  let decoded = next;
  for (let round = 0; round < DECODE_ROUNDS; round++) {
    let nextRound: string;
    try {
      nextRound = decodeURIComponent(decoded);
    } catch {
      return fallback;
    }
    if (nextRound === decoded) break;
    if (sameOriginPath(nextRound) === null) return fallback;
    decoded = nextRound;
  }

  // The output itself must be stable: parsing it again gives the same safe path.
  if (sameOriginPath(result) !== result) return fallback;
  return result;
}
