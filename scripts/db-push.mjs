#!/usr/bin/env node
// Apply supabase/migrations to a CLOUD Supabase project with the Supabase CLI.
// Order is always: local dev -> staging -> production.
//
//   npm run db:push:staging                          # dry run: lists pending migrations
//   npm run db:push:staging -- --apply               # actually applies them to staging
//   CONFIRM_PRODUCTION_MIGRATION=yes npm run db:push:production -- --apply
//
// Requires: SUPABASE_PROJECT_REF and SUPABASE_DB_URL (session pooler connection string of
// THAT project, from Dashboard > Connect). No `supabase link` and no account-wide
// SUPABASE_ACCESS_TOKEN, so staging credentials can only ever reach the staging DB.
// This script never resets or drops anything; `db push` only applies new migrations.
import { execFileSync } from "node:child_process";
import {
  assertDbUrl,
  assertSupabaseProject,
  loadTargetEnv,
  requireProdConfirmation,
  requireVars,
  resolveTarget,
} from "./_env-guard.mjs";

const SUPABASE_CLI = process.env.SUPABASE_CLI_VERSION ?? "3.7.0";
const [targetName, ...rest] = process.argv.slice(2);
const apply = rest.includes("--apply");
const target = resolveTarget(targetName);

loadTargetEnv(target);
requireVars(["SUPABASE_PROJECT_REF", "SUPABASE_DB_URL"]);
assertSupabaseProject(targetName);
assertDbUrl(targetName);
if (apply) requireProdConfirmation(targetName, "CONFIRM_PRODUCTION_MIGRATION");

const supabase = (args) => {
  console.log(`\n$ supabase ${args.join(" ")}`.replaceAll(process.env.SUPABASE_DB_URL, "<SUPABASE_DB_URL>"));
  execFileSync("npx", ["--yes", `supabase@${SUPABASE_CLI}`, ...args], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
};

// cmd.exe (Windows, shell: true) would split on &, so quote it there.
const dbUrl = process.platform === "win32" ? `"${process.env.SUPABASE_DB_URL}"` : process.env.SUPABASE_DB_URL;
// Supabase CLI 3.x: remote target is `--remote=<url>` (there is no --linked/--db-url).
supabase(["migration", "list", `--remote=${dbUrl}`]);
supabase(["db", "push", `--remote=${dbUrl}`, ...(apply ? ["--yes"] : ["--dry-run"])]);
if (!apply) console.log("\n[db-push] dry run only. Re-run with --apply to apply.");
