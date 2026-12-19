#!/usr/bin/env node
// Build with OpenNext and deploy to a Cloudflare Workers environment.
//
//   npm run deploy:staging                 # build + deploy worker "listingspark-staging"
//   npm run deploy:staging -- --dry-run    # build + `wrangler deploy --dry-run` (uploads nothing)
//   CONFIRM_PRODUCTION_DEPLOY=yes npm run deploy:production
//
// Requires (from .env.<target> locally, or CI env):
//   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, NEXT_PUBLIC_SITE_URL (https, checked
//   by assertSiteUrl),
//   SUPABASE_PROJECT_REF, wrangler.jsonc var TRUSTED_PROXY_IP_HEADER=cf-connecting-ip for the target
//   (checked by assertTrustedProxyHeader), and for a real deploy CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID.
// Runtime secrets are NOT handled here; set them once with `wrangler secret put --env <target>`.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  assertSiteUrl,
  assertSupabaseProject,
  assertTrustedProxyHeader,
  fail,
  loadTargetEnv,
  requireProdConfirmation,
  requireVars,
  resolveTarget,
} from "./_env-guard.mjs";

const [targetName, ...rest] = process.argv.slice(2);
const dryRun = rest.includes("--dry-run");
const target = resolveTarget(targetName);

// Next.js auto-loads these during `next build`; they could mix environments.
for (const f of [".env", ".env.local", ".env.production", ".env.production.local"]) {
  if (existsSync(f)) fail(`${f} exists and would be read by next build. Move it away before deploying.`);
}

loadTargetEnv(target);
process.env.APP_ENV = targetName;
process.env.NEXT_PUBLIC_APP_ENV = targetName;

requireVars(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SITE_URL", "SUPABASE_PROJECT_REF"]);
assertSupabaseProject(targetName);
assertSiteUrl(targetName);
assertTrustedProxyHeader(targetName);
if (!dryRun) {
  requireVars(["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"]);
  requireProdConfirmation(targetName, "CONFIRM_PRODUCTION_DEPLOY");
}

const run = (args) => {
  console.log(`\n$ npx ${args.join(" ")}`);
  execFileSync("npx", args, { stdio: "inherit", shell: process.platform === "win32" });
};

console.log(`[deploy] target=${targetName} worker=${target.worker} dryRun=${dryRun}`);
run(["opennextjs-cloudflare", "build", "--env", target.wranglerEnv]);
if (dryRun) {
  run(["wrangler", "deploy", "--dry-run", "--env", target.wranglerEnv, "--outdir", ".wrangler/dry-run"]);
} else {
  run(["opennextjs-cloudflare", "deploy", "--env", target.wranglerEnv]);
}
