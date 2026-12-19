// Shared guards so staging/dev can never be pointed at production by accident.
import { existsSync, readFileSync } from "node:fs";

export const TARGETS = {
  staging: { envFile: ".env.staging", worker: "listingspark-staging", wranglerEnv: "staging" },
  production: { envFile: ".env.prod", worker: "listingspark", wranglerEnv: "production" },
};

export function fail(msg) {
  console.error(`\n[guard] ${msg}\n`);
  process.exit(1);
}

export function resolveTarget(arg) {
  const t = TARGETS[arg];
  if (!t) fail(`Unknown target "${arg}". Use one of: ${Object.keys(TARGETS).join(", ")}`);
  return t;
}

// Load .env.<target> if present. Existing process.env (CI secrets) always wins.
export function loadTargetEnv(target) {
  if (existsSync(target.envFile)) {
    process.loadEnvFile(target.envFile);
    console.log(`[env] loaded ${target.envFile}`);
  } else {
    console.log(`[env] ${target.envFile} not found, using process environment (CI mode)`);
  }
}

export function requireVars(names) {
  const missing = names.filter((n) => !process.env[n]);
  if (missing.length) fail(`Missing required variables: ${missing.join(", ")}`);
}

// The Supabase URL must belong to the project ref declared for this target,
// staging must hold nothing that reaches prod, production must match its own ref.
export function assertSupabaseProject(targetName) {
  const ref = process.env.SUPABASE_PROJECT_REF;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (url) {
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      fail(`NEXT_PUBLIC_SUPABASE_URL is not a valid URL`);
    }
    if (["localhost", "127.0.0.1", "host.docker.internal"].includes(host)) {
      fail(`${targetName} cannot use a local Supabase URL (${host}).`);
    }
    if (host !== `${ref}.supabase.co`) {
      fail(`NEXT_PUBLIC_SUPABASE_URL (${host}) does not match SUPABASE_PROJECT_REF (${ref}).`);
    }
  }
  if (targetName === "staging") assertNoProdAccess();
  if (targetName === "production") {
    // The prod ref lives ONLY in the production environment and must match.
    const prodRef = process.env.SUPABASE_PROD_PROJECT_REF;
    if (!prodRef) fail("Production needs SUPABASE_PROD_PROJECT_REF (set only in the production environment).");
    if (ref !== prodRef) fail("SUPABASE_PROJECT_REF does not equal SUPABASE_PROD_PROJECT_REF. Refusing.");
    const stagingRef = process.env.SUPABASE_STAGING_PROJECT_REF;
    if (stagingRef && ref === stagingRef) {
      fail("Production is configured with the STAGING Supabase project ref. Refusing.");
    }
  }
}

// Staging must not even HOLD a way to reach production: no prod ref, and no
// account-wide Supabase token (it can open every project, prod included).
// Staging migrations use SUPABASE_DB_URL, which only reaches the staging DB.
export function assertNoProdAccess() {
  const forbidden = ["SUPABASE_PROD_PROJECT_REF", "SUPABASE_ACCESS_TOKEN", "CONFIRM_PRODUCTION_DEPLOY", "CONFIRM_PRODUCTION_MIGRATION"];
  const present = forbidden.filter((n) => process.env[n]);
  if (present.length) {
    fail(`Staging must not have ${present.join(", ")} in its environment (production-only). Remove it.`);
  }
  // Payments on staging are always Paddle sandbox.
  const paddleEnv = process.env.NEXT_PUBLIC_PADDLE_ENV;
  if (paddleEnv && paddleEnv !== "sandbox") fail(`Staging needs NEXT_PUBLIC_PADDLE_ENV=sandbox (got "${paddleEnv}").`);
  if ((process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN ?? "").startsWith("live_")) {
    fail("Staging has a LIVE Paddle client token. Use the sandbox (test_...) token.");
  }
}

// SUPABASE_DB_URL must point at THIS target's project (pooler user
// "postgres.<ref>" or direct host "db.<ref>.supabase.co") and never at a local DB.
export function assertDbUrl(targetName) {
  const ref = process.env.SUPABASE_PROJECT_REF;
  let u;
  try {
    u = new URL(process.env.SUPABASE_DB_URL);
  } catch {
    fail("SUPABASE_DB_URL is not a valid postgresql:// URL.");
  }
  if (!/^postgres(ql)?:$/.test(u.protocol)) fail("SUPABASE_DB_URL must start with postgresql://");
  if (["localhost", "127.0.0.1", "host.docker.internal"].includes(u.hostname)) {
    fail(`${targetName} cannot use a local database URL.`);
  }
  const matches = decodeURIComponent(u.username) === `postgres.${ref}` || u.hostname === `db.${ref}.supabase.co`;
  if (!matches) fail(`SUPABASE_DB_URL does not belong to project ${ref}. Refusing.`);
}

// NEXT_PUBLIC_SITE_URL is baked into the build and used for magic-link and
// checkout return links. Staging and production both need a real https origin;
// production must never point at a local host, a temporary tunnel or staging.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]", "host.docker.internal"]);

export function assertSiteUrl(targetName) {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (!raw) fail(`${targetName} needs NEXT_PUBLIC_SITE_URL (magic-link login is off without it).`);
  let u;
  try {
    u = new URL(raw);
  } catch {
    fail(`NEXT_PUBLIC_SITE_URL is not a valid URL (${raw}).`);
  }
  if (u.protocol !== "https:") fail(`${targetName} needs an https:// NEXT_PUBLIC_SITE_URL (got ${u.protocol}//).`);
  const host = u.hostname.toLowerCase();
  if (LOCAL_HOSTS.has(host) || host.endsWith(".localhost") || /^127\./.test(host)) {
    fail(`${targetName} NEXT_PUBLIC_SITE_URL points to a local host (${host}).`);
  }
  if ((u.pathname !== "/" && u.pathname !== "") || u.search || u.hash) {
    fail("NEXT_PUBLIC_SITE_URL must be a bare origin like https://example.com (no path, query or hash).");
  }
  if (host.endsWith(".workers.dev")) {
    const worker = host.split(".")[0];
    const expected = TARGETS[targetName].worker;
    if (worker !== expected) {
      fail(`NEXT_PUBLIC_SITE_URL is the workers.dev URL of "${worker}", but ${targetName} deploys "${expected}".`);
    }
  }
  if (targetName === "production") {
    if (host === "trycloudflare.com" || host.endsWith(".trycloudflare.com")) {
      fail("Production NEXT_PUBLIC_SITE_URL cannot be a temporary trycloudflare.com tunnel.");
    }
    if (/(^|[.-])staging([.-]|$)/.test(host)) fail(`Production NEXT_PUBLIC_SITE_URL looks like staging (${host}).`);
  }
}

// Staging and production run on Cloudflare, where cf-connecting-ip is set by
// Cloudflare and cannot be spoofed. The wrangler var must say exactly that.
export const TRUSTED_PROXY_IP_HEADER = "cf-connecting-ip";

export function assertTrustedProxyHeader(targetName, configPath = "wrangler.jsonc") {
  const { wranglerEnv } = TARGETS[targetName];
  let config;
  try {
    // wrangler.jsonc only uses full-line // comments.
    const json = readFileSync(configPath, "utf8")
      .split(/\r?\n/)
      .filter((line) => !line.trim().startsWith("//"))
      .join("\n");
    config = JSON.parse(json);
  } catch (err) {
    fail(`Cannot read ${configPath} to check TRUSTED_PROXY_IP_HEADER (${err.message}).`);
  }
  const value = config?.env?.[wranglerEnv]?.vars?.TRUSTED_PROXY_IP_HEADER;
  if (value !== TRUSTED_PROXY_IP_HEADER) {
    fail(
      `${configPath} env.${wranglerEnv}.vars.TRUSTED_PROXY_IP_HEADER must be "${TRUSTED_PROXY_IP_HEADER}" ` +
        `(got ${value === undefined ? "nothing" : JSON.stringify(value)}).`,
    );
  }
  // .env.prod/.env.staging may carry a different value for the self-hosted
  // Docker container (e.g. x-real-ip behind nginx, see docker-start-guard.mjs).
  // The Worker always gets the wrangler var above, so drop the env value here
  // so it can never reach the Worker build.
  const fromEnv = (process.env.TRUSTED_PROXY_IP_HEADER ?? "").trim().toLowerCase();
  if (fromEnv && fromEnv !== TRUSTED_PROXY_IP_HEADER) {
    console.log(
      `[guard] TRUSTED_PROXY_IP_HEADER=${JSON.stringify(fromEnv)} in the env is for Docker only; ` +
        `the ${targetName} Worker uses "${TRUSTED_PROXY_IP_HEADER}" from ${configPath}.`,
    );
  }
  delete process.env.TRUSTED_PROXY_IP_HEADER;
}

export function requireProdConfirmation(targetName, flag) {
  if (targetName === "production" && process.env[flag] !== "yes") {
    fail(`Production action blocked. Re-run with ${flag}=yes after staging has been verified.`);
  }
}
