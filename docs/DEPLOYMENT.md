# ListingSpark — environments, databases, migrations, deploy

Budget is $0: Cloudflare Workers free plan on `*.workers.dev`, Supabase free plan
(2 projects), Gemini free tier, Paddle Billing **sandbox**. No custom domain.

## 1. Environments at a glance

| | dev | staging | production |
|---|---|---|---|
| Runs on | your machine (`npm run dev` or `npm run docker:dev`) | Cloudflare Worker `listingspark-staging` | Cloudflare Worker `listingspark` |
| URL | native `npm run dev`: http://localhost:3000 · Docker: http://localhost:3001 | https://listingspark-staging.&lt;acct&gt;.workers.dev | https://listingspark.&lt;acct&gt;.workers.dev |
| Database | **local** Supabase (`npx supabase start`) | Supabase project `listingspark-staging` | Supabase project `listingspark-prod` |
| Env file (gitignored) | `.env.dev` | `.env.staging` | `.env.prod` |
| Wrangler env | top level (`listingspark-local`, preview only) | `--env staging` | `--env production` |
| Secrets | `.env.dev` / `.dev.vars` | `wrangler secret put … --env staging` | `wrangler secret put … --env production` |
| Paddle (`NEXT_PUBLIC_PADDLE_ENV`) | sandbox | sandbox (enforced by the deploy guard) | sandbox until a paid launch is decided |
| `NEXT_PUBLIC_SITE_URL` | http://localhost:3001 (Docker) / :3000 (native) | **required**, https, staging workers.dev URL | **required**, https; never localhost, trycloudflare.com, or staging |
| Turnstile (optional) | off, or Cloudflare test keys | own widget keys | own widget keys |
| Compose project / port | `listingspark-dev` / 3001 | `listingspark-staging` / 3002 | `listingspark-prod` / 3003 |

### Three separate databases

1. **dev** — Supabase local stack via the Supabase CLI (Docker). Data lives in
   Docker volumes owned by the CLI (`supabase_db_listingspark`, …). Nothing leaves
   your machine. Auth emails (magic links) land in the local mail catcher shown by
   `npm run db:status` (port 54324), not in real inboxes.
2. **staging** — Supabase free project #1, name it `listingspark-staging`.
3. **production** — Supabase free project #2, name it `listingspark-prod`.

The free plan allows exactly 2 active projects, so there is no spare: don't create
throwaway projects on the same org.

**Isolation rules (enforced by `scripts/_env-guard.mjs`):**
- `NEXT_PUBLIC_SUPABASE_URL` must equal `https://$SUPABASE_PROJECT_REF.supabase.co`.
- Staging holds **nothing** that can reach prod. Staging scripts refuse to run if
  `SUPABASE_PROD_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN` (account-wide, opens every
  project) or a `CONFIRM_PRODUCTION_*` flag is present in their environment.
- Migrations connect with `SUPABASE_DB_URL` (that project's own pooler URL,
  `supabase db push --remote=<url>`), never `supabase link` + account token. The
  guard checks the URL belongs to `SUPABASE_PROJECT_REF` and is not local.
- `SUPABASE_PROD_PROJECT_REF` lives only in the production environment and must
  equal its `SUPABASE_PROJECT_REF`; production optionally refuses the staging ref
  (`SUPABASE_STAGING_PROJECT_REF`).
- Cloudflare API tokens are account-wide (they can't be limited to one Worker).
  The deploy script hard-codes the Worker name per target, but for full isolation
  use a separate (free) Cloudflare account for staging, or keep the production
  token only in the production environment with required reviewers.
- Staging/prod refuse local URLs; `scripts/env-dev.mjs` refuses non-local URLs.
- `NEXT_PUBLIC_SITE_URL` is required for staging and production (without it the app
  turns magic-link login off). `scripts/deploy.mjs` refuses to build if it is empty,
  not `https://`, a local host, has a path, or is another environment's workers.dev
  URL. Production also refuses `*.trycloudflare.com` and hosts that look like staging.
- Staging and production deploys refuse to run unless `wrangler.jsonc` sets
  `TRUSTED_PROXY_IP_HEADER` to exactly `cf-connecting-ip` for that env (see below).
- Production deploys/migrations need `CONFIRM_PRODUCTION_DEPLOY=yes` /
  `CONFIRM_PRODUCTION_MIGRATION=yes`.
- Use different keys per env (Gemini key, Paddle client token + webhook secret,
  Supabase service role key all differ by project anyway).

In each Supabase project set **Authentication → URL Configuration**:
- Site URL = that environment's workers.dev URL
- Redirect URLs = `<site url>/**` (magic links land on `<site url>/auth/callback`)

Paddle (sandbox) notification destination per environment: `POST <site url>/api/webhooks/billing`,
secret = that env's `PADDLE_WEBHOOK_SECRET`, `subscription.*` events (list in HANDOFF.md).
`NEXT_PUBLIC_PADDLE_ENV`, `NEXT_PUBLIC_PADDLE_CLIENT_TOKEN`, `NEXT_PUBLIC_PADDLE_PRICE_ID_PRO`
are build-time values (GitHub environment *variables*), not Worker secrets.

Cloudflare Turnstile (optional CAPTCHA on `/login`): on only when both
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` (build-time GitHub *variable*) and
`TURNSTILE_SECRET_KEY` (Worker secret, never `NEXT_PUBLIC_*`) are set. Create one
widget per environment (Cloudflare dashboard → Turnstile → Add site, hostname = that
env's site URL). The login email limit (migration `20261219040000_login_rate_limit`)
works without Turnstile; it hashes email/IP with `SUPABASE_SECRET_KEY`.

`TRUSTED_PROXY_IP_HEADER` (server only) is **set to `cf-connecting-ip` on the staging and production
Workers** as a backup for the app's own Cloudflare detection. It is a plain var
in `wrangler.jsonc` (`env.staging.vars` / `env.production.vars`), not a secret:
Cloudflare sets that header itself and clients cannot spoof it.
`scripts/deploy.mjs` (`assertTrustedProxyHeader`) refuses to deploy if the wrangler
var is missing or anything other than `cf-connecting-ip`; a value in
`.env.staging`/`.env.prod` is only for Docker (below) and is dropped before the
Worker build. **Docker prod/staging (self-host) require it** unless Turnstile is on:
see section 5. Never `x-forwarded-for` on a directly exposed app (clients can spoof
it). Dev keeps it empty in `.env.dev`; all requests then share one 60/hour IP bucket.

`LOGIN_GLOBAL_LIMIT_PER_HOUR` (server only, optional): cap on login emails per hour
across all addresses. Positive integer; unset/empty = 500. The app logs a warning at
80%; when the cap is reached only existing accounts get an email. On Workers set it,
if needed, as a plain var per env in `wrangler.jsonc` (`env.<target>.vars`, not a
secret, e.g. `"LOGIN_GLOBAL_LIMIT_PER_HOUR": "1000"`); for Docker put it in
`.env.<target>`. Not set in the repo, so the default 500 applies.
Staging must never list the prod URL and vice versa.

## 2. Local development

```sh
npm ci
npm run db:start          # npx supabase start (needs Docker running). First run pulls images.
npm run env:dev           # writes .env.dev from `supabase status` (local keys only)
npm run db:migrate:local  # apply new migrations to the local DB

# either native…
cp .env.dev .env.development.local && npm run dev   # see note below
# …or in Docker (hot reload, runs as non-root):
npm run docker:dev        # http://localhost:3001 (3000 is left free for native npm run dev)
```

Note on native `npm run dev`: Next.js only auto-loads `.env`, `.env.local`,
`.env.development`. Simplest: `cp .env.dev .env.development.local` (gitignored by
`.env.*`). Docker mode reads `.env.dev` directly.

In Docker mode the app keeps `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321`
(same URL for browser and server). Because 127.0.0.1 inside the container is the
container itself, `scripts/dev-supabase-forward.mjs` runs next to `next dev` and
relays 127.0.0.1:54321 to the host's Supabase via `host.docker.internal`.

`next dev` in the container listens on the same port as the host (`DEV_APP_PORT`,
default 3001) and without `--hostname`: Next builds `request.url` from the bind
address, and `--hostname 0.0.0.0` made `/auth/callback` redirect to
`http://0.0.0.0:3000` (broken login).

`node_modules` lives in the `listingspark-dev-node-modules` volume, so it does not
follow `package.json` by itself. After a pull that adds a dependency (e.g. "Can't
resolve '@paddle/paddle-js'"), refresh it in place — no need to delete the volume:
`docker exec listingspark-dev-app-1 npm ci && docker restart listingspark-dev-app-1`.

Magic-link login locally: enter any email at `/login`, open Mailpit
(http://127.0.0.1:54324), click the link. Studio: http://127.0.0.1:54323.

Stop: `docker compose -f docker-compose.yml -f docker-compose.dev.yml down`
(no `-v`; volumes are kept) and `npm run db:stop` (keeps local DB data).
`npx supabase db reset` wipes and re-seeds the **local** DB only — never run it
with `--remote`.

## 3. Migrations (Supabase CLI, `supabase/migrations/`)

Always **dev → staging → production**, the same SQL files, never edited after
they reach staging.

1. Create: `npm run db:migration:new -- <short_name>` → `supabase/migrations/<timestamp>_<short_name>.sql`
2. Apply locally: `npm run db:migrate:local`, test the app, commit the file.
3. Staging (after merge to the staging branch / by CI):
   `npm run db:push:staging` (dry run, lists pending) → `npm run db:push:staging -- --apply`
4. Verify staging app.
5. Production (manual approval):
   `npm run db:push:production` (dry run) →
   `CONFIRM_PRODUCTION_MIGRATION=yes npm run db:push:production -- --apply`

Migrations must be backward compatible with the currently deployed code
(expand → deploy code → contract later), because DB push and worker deploy are
separate steps. `db push` only applies new files; nothing here resets or drops.

## 4. Cloudflare Workers deploy

Config: `wrangler.jsonc` (`env.staging` → `listingspark-staging`,
`env.production` → `listingspark`) and `open-next.config.ts`.

One-time per environment (person with the Cloudflare account):
```sh
npx wrangler login     # or CLOUDFLARE_API_TOKEN in CI
for s in SUPABASE_SECRET_KEY GEMINI_API_KEY PADDLE_WEBHOOK_SECRET; do
  npx wrangler secret put $s --env staging
done
npx wrangler secret put TURNSTILE_SECRET_KEY --env staging   # optional (with the site key)
# later, same with --env production
```
Not a secret, already in the repo: `wrangler.jsonc` sets
`TRUSTED_PROXY_IP_HEADER=cf-connecting-ip` in `vars` for both envs. Do not
`wrangler secret put` it (a secret with the same name would conflict with the var).

Deploy checklist (staging, then production):
- [ ] Worker secrets above set for the target env.
- [ ] `wrangler.jsonc` `env.<target>.vars.TRUSTED_PROXY_IP_HEADER` is `cf-connecting-ip`
      (the deploy guard refuses anything else).
- [ ] Optional: `LOGIN_GLOBAL_LIMIT_PER_HOUR` in `env.<target>.vars` if 500/hour is not right.
- [ ] `NEXT_PUBLIC_SITE_URL` is the target's https origin; Supabase Auth URLs and the
      Paddle notification destination point at it.
- [ ] Migrations dry run reviewed, then applied (`db:push:<target>`).

Deploy:
```sh
npm run deploy:staging:dry   # OpenNext build + wrangler --dry-run (uploads nothing)
npm run deploy:staging       # build + deploy listingspark-staging
CONFIRM_PRODUCTION_DEPLOY=yes npm run deploy:production
```
`npm run deploy` (bare) is intentionally disabled.

`NEXT_PUBLIC_*` values are compiled into the bundle, so the build must run with
the target environment's values (from `.env.<target>` locally or CI secrets).
`scripts/deploy.mjs` refuses to build if `.env`, `.env.local` or
`.env.production*` exist, because Next would mix them in.

## 5. Docker (local dev + CI only)

- `Dockerfile` targets: `dev` (next dev) and `runner` (standalone `next start`,
  ~small alpine image). All run as user `node` (uid 1000).
- `docker-compose.yml` + one of `docker-compose.{dev,staging,prod}.yml`. Each
  override has its own project name, network (`listingspark-<env>-net`), volumes,
  env file and host port, so environments never share state.
- Staging/prod overrides are for local smoke tests of a production build only;
  prod requires `APP_VERSION` (pinned tag, never `latest`).
- Prod and staging containers start through `start-guard.mjs`
  (`scripts/docker-start-guard.mjs`) and **refuse to start** when
  `TRUSTED_PROXY_IP_HEADER` is empty and Turnstile is off (needs both
  `TURNSTILE_SECRET_KEY` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY`). Without either, the
  app rejects every login email off Cloudflare. Allowed values: the header the
  fronting reverse proxy **overwrites** on every request, e.g. `x-real-ip` with nginx
  `proxy_set_header X-Real-IP $remote_addr;`, or `cf-connecting-ip` when Cloudflare
  proxies the host. Never `x-forwarded-for` when the container is reachable directly
  (the guard warns on it). For a local staging smoke test without a proxy, use
  Cloudflare's Turnstile test keys (see `.env.example`). Dev is unchanged.
- Self-host checklist: `.env.prod` has `TRUSTED_PROXY_IP_HEADER` (or Turnstile keys),
  optional `LOGIN_GLOBAL_LIMIT_PER_HOUR`, and the proxy really overwrites that header.
