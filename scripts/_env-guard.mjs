// Shared guards so staging/dev can never be pointed at production by accident.
import { existsSync } from "node:fs";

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
// and staging must never use the production ref.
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
  const prodRef = process.env.SUPABASE_PROD_PROJECT_REF;
  const stagingRef = process.env.SUPABASE_STAGING_PROJECT_REF;
  if (targetName === "staging" && prodRef && ref === prodRef) {
    fail(`Staging is configured with the PRODUCTION Supabase project ref. Refusing.`);
  }
  if (targetName === "production" && stagingRef && ref === stagingRef) {
    fail(`Production is configured with the STAGING Supabase project ref. Refusing.`);
  }
}

export function requireProdConfirmation(targetName, flag) {
  if (targetName === "production" && process.env[flag] !== "yes") {
    fail(`Production action blocked. Re-run with ${flag}=yes after staging has been verified.`);
  }
}
