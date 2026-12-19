#!/usr/bin/env node
// Apply supabase/migrations to a CLOUD Supabase project with the Supabase CLI.
// Order is always: local dev -> staging -> production.
//
//   npm run db:push:staging                          # dry run: lists pending migrations
//   npm run db:push:staging -- --apply               # actually applies them to staging
//   CONFIRM_PRODUCTION_MIGRATION=yes npm run db:push:production -- --apply
//
// Requires: SUPABASE_PROJECT_REF, SUPABASE_DB_PASSWORD and (CI) SUPABASE_ACCESS_TOKEN.
// This script never resets or drops anything; `db push` only applies new migrations.
import { execFileSync } from "node:child_process";
import {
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
requireVars(["SUPABASE_PROJECT_REF", "SUPABASE_DB_PASSWORD"]);
assertSupabaseProject(targetName);
if (apply) requireProdConfirmation(targetName, "CONFIRM_PRODUCTION_MIGRATION");

const supabase = (args) => {
  console.log(`\n$ supabase ${args.join(" ")}`);
  execFileSync("npx", ["--yes", `supabase@${SUPABASE_CLI}`, ...args], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
};

supabase(["link", "--project-ref", process.env.SUPABASE_PROJECT_REF]);
supabase(["migration", "list", "--linked"]);
supabase(["db", "push", "--linked", ...(apply ? [] : ["--dry-run"])]);
if (!apply) console.log("\n[db-push] dry run only. Re-run with --apply to apply.");
