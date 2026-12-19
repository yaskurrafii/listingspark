// Startup guard for the self-hosted Docker image (docker-compose.prod.yml and
// docker-compose.staging.yml run it as the container command; dev does not).
// Copied into the runner image as /app/start-guard.mjs.
//
// Off Cloudflare the app only knows the client IP from TRUSTED_PROXY_IP_HEADER.
// Without it (and without Turnstile) production login refuses every email, so
// refuse to start instead and say why. Cloudflare Workers is covered separately
// by the wrangler var (scripts/_env-guard.mjs, assertTrustedProxyHeader).
//
// Allowed values: the header your fronting reverse proxy OVERWRITES on every
// request, e.g. x-real-ip (nginx: proxy_set_header X-Real-IP $remote_addr;) or
// cf-connecting-ip when Cloudflare proxies the host. Never x-forwarded-for when
// the container is reachable directly: clients can spoof it.

const clean = (v) => (v ?? "").trim();
const header = clean(process.env.TRUSTED_PROXY_IP_HEADER).toLowerCase();
const turnstile =
  clean(process.env.TURNSTILE_SECRET_KEY) !== "" && clean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) !== "";

function refuse(msg) {
  console.error(`[start-guard] ${msg}`);
  process.exit(1);
}

if (header) {
  if (!/^[a-z0-9-]{1,64}$/.test(header)) {
    refuse(`TRUSTED_PROXY_IP_HEADER="${header}" is not a valid header name (letters, digits, "-").`);
  }
  if (header === "x-forwarded-for") {
    console.warn(
      "[start-guard] TRUSTED_PROXY_IP_HEADER=x-forwarded-for: only safe behind a proxy that appends the real client IP " +
        "(the app uses the right-most entry). Never use it when the container is directly exposed.",
    );
  }
  console.log(`[start-guard] client IP header: ${header}${turnstile ? " (Turnstile on)" : ""}`);
} else if (turnstile) {
  console.log("[start-guard] TRUSTED_PROXY_IP_HEADER unset; Turnstile on, so login stays protected.");
} else {
  refuse(
    "TRUSTED_PROXY_IP_HEADER is empty and Turnstile is off (needs TURNSTILE_SECRET_KEY and " +
      "NEXT_PUBLIC_TURNSTILE_SITE_KEY). Set it to the header your reverse proxy overwrites, e.g. " +
      "x-real-ip (nginx) or cf-connecting-ip (behind Cloudflare). Never x-forwarded-for when directly exposed.",
  );
}

await import("./server.js");
