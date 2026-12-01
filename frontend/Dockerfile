# syntax=docker/dockerfile:1

# ---- deps: install dependencies with pnpm (uses the committed lockfile) ----
# Readable tag retained alongside the immutable multi-arch digest pin.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# ---- builder: compile the production Next.js build ----
# Same readable node:22-alpine tag and manifest digest as the deps stage.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS builder
WORKDIR /app
RUN corepack enable
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Disable telemetry and build in standalone mode (see next.config.mjs).
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

# ---- runner: minimal runtime image, no build tooling or dev deps ----
# Same readable node:22-alpine tag and manifest digest as the deps stage.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS runner
WORKDIR /app
# Trivy identified CVE-2026-124709 in the pinned base's OpenSSL packages.
# Install the explicit fixed Alpine package revisions before copying the app.
RUN apk add --no-cache 'libcrypto3=3.5.9-r2' 'libssl3=3.5.9-r2' \
  && test "$(apk info -v libcrypto3)" = "libcrypto3-3.5.9-r2" \
  && test "$(apk info -v libssl3)" = "libssl3-3.5.9-r2"
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# Runtime needs Node, not the bundled npm CLI and its extra dependency tree.
RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Standalone output: a self-contained server.js plus only the node_modules
# it actually needs. Static assets and public files are copied alongside it.
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null 2>&1 || exit 1

CMD ["node", "server.js"]
