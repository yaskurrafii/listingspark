import { publicEnv } from "@/lib/env";

/** Absolute site origin: NEXT_PUBLIC_SITE_URL if set, else the request's own origin. */
export function siteOrigin(requestUrl: string | URL | null, headers?: Headers): string {
  const configured = publicEnv.siteUrl();
  if (configured) return configured.replace(/\/+$/, "");
  if (requestUrl) return new URL(requestUrl).origin;
  const host = headers?.get("x-forwarded-host") ?? headers?.get("host") ?? "localhost:3000";
  const proto = headers?.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Only allow same-site relative redirects (prevents open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : fallback;
}
