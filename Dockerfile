# One image with several uses: `--target app` is the website, `--target worker` does the work behind it,
# `--target copies` copies the whole platform to another storage, and `--target build` has the tools
# that change the database. docs/RUNBOOK.md has the commands.
# It holds no settings and no secrets: both come from the environment when a container starts.
FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Only the packages that run in production. Without omit=optional npm also installs the tools for
# development that other packages name as optional partners, such as Playwright.
FROM base AS packages
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund

FROM base AS build
COPY package.json package-lock.json .npmrc ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npx prisma generate && npm run build && rm -rf .next/cache

FROM base AS runtime
ENV NODE_ENV=production
# Alpine repairs weaknesses faster than the base image is made again. CI fails on a known one.
RUN apk upgrade --no-cache
# npm is not needed any more, and less software has fewer weaknesses.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /opt/yarn* /usr/local/bin/yarn*
# The files belong to root, so the program cannot change itself. It also runs with --read-only.
COPY --from=packages /app/node_modules ./node_modules
# The one optional package that is needed: Next.js reads next.config.ts with it.
COPY --from=build /app/node_modules/@next ./node_modules/@next
COPY --from=build /app/package.json /app/next.config.ts ./
COPY --from=build /app/tools/next.mjs ./tools/next.mjs
COPY --from=build /app/.next ./.next
COPY --from=build /app/dist ./dist
# The chat for websites of customers sends these two along. tests/unit/image.test.ts
COPY --from=build /app/src/styles/tokens.css /app/src/styles/widget.css ./src/styles/
# The papers for customers carry their font with them.
COPY --from=build /app/src/styles/fonts/vazirmatn-regular.ttf ./src/styles/fonts/
USER node

# Give a container at least 35 seconds to stop, for example `docker stop --time 35`: on SIGTERM the
# worker finishes its events.
FROM runtime AS worker
HEALTHCHECK --interval=15s --timeout=10s --start-period=20s --retries=3 \
  CMD ["node", "dist/worker-health.js"]
CMD ["node", "dist/worker.js"]

# The program that seals the copies. The package of Alpine is built with an older Go that has a known
# weakness. Go compares each source with its public list of checksums.
FROM golang:1.27.5-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS age
RUN CGO_ENABLED=0 GOBIN=/out go install -trimpath -ldflags=-s \
  filippo.io/age/cmd/age@v1.4.0 filippo.io/age/cmd/age-keygen@v1.4.0

# The programs of PostgreSQL must have the same main version as the server. See src/copies.
FROM runtime AS copies
USER root
COPY --from=age /out/ /usr/local/bin/
RUN apk add --no-cache postgresql18 postgresql18-contrib \
  && mkdir /copies && chown node:node /copies
USER node
ENV TMPDIR=/copies
CMD ["node", "dist/copies.js", "run"]

# The last target is the one without --target. It speaks http and belongs behind a reverse proxy.
FROM runtime AS app
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health/live').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "tools/next.mjs", "start", "-H", "0.0.0.0", "-p", "3000"]
