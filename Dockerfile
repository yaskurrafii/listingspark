# syntax=docker/dockerfile:1.7
#
# ListingSpark container image — LOCAL DEV + CI ONLY.
# Staging and production run on Cloudflare Workers (OpenNext), not on this image.
#
# Targets:
#   dev     -> `next dev`, source bind-mounted by docker-compose.dev.yml
#   runner  -> small production-mode image (`next start` via standalone server),
#              used for staging/prod smoke tests and CI
#
# Every stage that runs code runs as the non-root `node` user (uid 1000).

# Pinned base image. Bump deliberately; never use :latest.
# Debian slim (glibc), not alpine: next.config calls initOpenNextCloudflareForDev(),
# which spawns Cloudflare's workerd binary during `next dev` and `next build`,
# and workerd only ships glibc builds.
ARG NODE_IMAGE=node:24.24.0-trixie-slim

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS base
# ca-certificates: workerd (started by initOpenNextCloudflareForDev) needs the
# system CA store; slim images ship without it.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN chown node:node /app

# ---------------------------------------------------------------------------
# deps: install exactly what package-lock.json says (cached between builds)
FROM base AS deps
COPY --chown=node:node package.json package-lock.json ./
USER node
RUN --mount=type=cache,target=/home/node/.npm,uid=1000,gid=1000 \
    npm ci --no-audit --no-fund

# ---------------------------------------------------------------------------
# dev: hot-reload dev server. Source code is bind-mounted over /app at runtime;
# node_modules and .next live in named volumes (see docker-compose.dev.yml).
FROM base AS dev
ENV NODE_ENV=development \
    WATCHPACK_POLLING=true
USER node
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node . .
RUN mkdir -p .next
EXPOSE 3000
# No --hostname: Next derives request.url from it (0.0.0.0 breaks auth redirects).
CMD ["npx", "next", "dev", "--port", "3000"]

# ---------------------------------------------------------------------------
# builder: production build. Only PUBLIC values may be passed as build args —
# NEXT_PUBLIC_* are inlined into the JS bundle. Never pass server secrets here.
FROM base AS builder
USER node
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node . .
ARG APP_ENV=development
ARG NEXT_PUBLIC_APP_ENV=${APP_ENV}
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_PADDLE_ENV=sandbox
ARG NEXT_PUBLIC_PADDLE_CLIENT_TOKEN
ARG NEXT_PUBLIC_PADDLE_PRICE_ID_PRO
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
# NEXT_PRIVATE_STANDALONE is the same switch OpenNext uses: it emits
# .next/standalone without having to edit next.config.
ENV APP_ENV=${APP_ENV} \
    NEXT_PUBLIC_APP_ENV=${NEXT_PUBLIC_APP_ENV} \
    NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL} \
    NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL} \
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY} \
    NEXT_PUBLIC_PADDLE_ENV=${NEXT_PUBLIC_PADDLE_ENV} \
    NEXT_PUBLIC_PADDLE_CLIENT_TOKEN=${NEXT_PUBLIC_PADDLE_CLIENT_TOKEN} \
    NEXT_PUBLIC_PADDLE_PRICE_ID_PRO=${NEXT_PUBLIC_PADDLE_PRICE_ID_PRO} \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY} \
    NODE_ENV=production \
    NEXT_PRIVATE_STANDALONE=true
RUN npx next build && mkdir -p public

# ---------------------------------------------------------------------------
# runner: minimal runtime — standalone server + static assets only.
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
# Startup guard used by the prod/staging compose overrides (command: start-guard.mjs).
COPY scripts/docker-start-guard.mjs ./start-guard.mjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "server.js"]
