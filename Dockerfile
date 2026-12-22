# syntax=docker/dockerfile:1

# Base image: Node 26 with Corepack-managed Yarn 4. Keep the version in
# sync with .github/workflows/ci.yml so the shipped image matches CI.
FROM node:26.15.1-bookworm-slim AS base
ENV YARN_ENABLE_GLOBAL_CACHE=false
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app
# Node 25+ images no longer bundle Corepack, so install it explicitly.
RUN npm install -g corepack@0.37.0 && corepack enable

# Dependencies. Includes the toolchain for native modules (better-sqlite3),
# in case prebuilt binaries are unavailable for the target platform.
FROM base AS deps
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY package.json yarn.lock .yarnrc.yml ./
RUN yarn install --immutable

# Dev stage used by docker-compose: source is bind-mounted over /app at runtime.
FROM deps AS dev
ENV NODE_ENV=development
EXPOSE 3000
CMD ["yarn", "dev", "--host"]

# Build the production bundle (.output).
FROM deps AS build
COPY . .
RUN yarn build

# Production runtime: just the self-contained Nitro output, no package manager.
FROM base AS prod
ENV NODE_ENV=production
ENV NUXT_HOST=0.0.0.0
ENV NUXT_PORT=3000
COPY --from=build /app/.output ./.output
COPY docker-entrypoint.sh ./
# The command line (`chohle admin:create`). It sits next to the server so it
# finds the same database driver and password hash, and it runs as the same
# unprivileged user, so it never leaves root-owned files in the data volume.
COPY scripts/chohle.mjs ./.output/server/chohle.mjs
COPY <<'EOF' /usr/local/bin/chohle
#!/bin/sh
cd /app
if [ "$(id -u)" = "0" ] && [ "$CHOHLE_RUN_AS_ROOT" != "true" ]; then
  exec setpriv --reuid=node --regid=node --init-groups node .output/server/chohle.mjs "$@"
fi
exec node .output/server/chohle.mjs "$@"
EOF
RUN chmod +x /usr/local/bin/chohle
# The server runs as the unprivileged `node` user (the entrypoint drops to it),
# so a hole in the app is not root inside the container. A fresh data volume
# takes its ownership from this directory.
RUN mkdir -p /app/data && chown node:node /app/data
EXPOSE 3000
# Maps deployment settings (.env) to the names the built server reads at
# runtime, then starts it. See the script for details.
CMD ["sh", "./docker-entrypoint.sh"]
