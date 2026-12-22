#!/bin/sh
# Start script of the production image. The app is built once and published,
# so settings that nuxt.config.ts reads from the environment at build time have
# to be handed to the running server under the names Nitro reads at runtime.
set -e

# Session secret. Deployments set up before nuxt-auth-utils 0.6 still carry
# NUXT_SESSION_PASSWORD; keep them working instead of failing every login.
export NUXT_APP_SECRET="${NUXT_APP_SECRET:-$NUXT_SESSION_PASSWORD}"

# Public origin for absolute URLs in emails, derived from DOMAIN when not set.
if [ -z "$NUXT_SITE_URL" ] && [ -n "$DOMAIN" ]; then
  export NUXT_SITE_URL="https://$DOMAIN"
fi

# Client addresses for rate limiting. With DOMAIN set this is the bundled Caddy
# deployment: one proxy in front, which writes the client into X-Forwarded-For.
# Without it the app is reached directly and that header is ignored.
if [ -z "$NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS" ] && [ -n "$DOMAIN" ]; then
  export NUXT_RATE_LIMIT_TRUSTED_PROXY_HOPS=1
fi

# Demo banner in the UI (the server side reads CHOHLE_DEMO itself).
if [ "$CHOHLE_DEMO" = "true" ]; then
  export NUXT_PUBLIC_DEMO=true
fi

# Company mode: the Team tab in the UI (the server side reads CHOHLE_TEAM itself).
if [ "$CHOHLE_TEAM" = "true" ]; then
  export NUXT_PUBLIC_TEAM=true
fi

# Optional assistant.
if [ "$CHOHLE_ASSISTANT" = "true" ]; then
  export NUXT_ASSISTANT_ENABLED=true
  export NUXT_PUBLIC_ASSISTANT_ENABLED=true
fi
[ -n "$NUXT_LLM_BASE_URL" ] && export NUXT_ASSISTANT_BASE_URL="$NUXT_LLM_BASE_URL"
[ -n "$NUXT_LLM_MODEL" ] && export NUXT_ASSISTANT_MODEL="$NUXT_LLM_MODEL"
[ -n "$NUXT_LLM_API_KEY" ] && export NUXT_ASSISTANT_API_KEY="$NUXT_LLM_API_KEY"

# Run as the unprivileged `node` user. The container starts as root only to
# hand over data written by earlier versions, which ran as root; a container
# started with its own --user skips all of this. CHOHLE_RUN_AS_ROOT=true keeps
# the old behaviour (e.g. a bank statement folder only root may read).
if [ "$(id -u)" = "0" ] && [ "$CHOHLE_RUN_AS_ROOT" != "true" ]; then
  for dir in /app/data "$(dirname "${DATABASE_PATH:-/app/data/chohle.db}")" \
    "${UPLOADS_PATH:-/app/data/uploads}" "${DEMO_DATA_PATH:-/app/data/demo}"; do
    mkdir -p "$dir"
    # Only what root wrote, which is what earlier versions of this image left
    # behind: files of another owner on a shared mount are not ours to take.
    # A no-op on later starts.
    find "$dir" -user root -exec chown node:node {} +
  done
  exec setpriv --reuid=node --regid=node --init-groups node .output/server/index.mjs
fi

exec node .output/server/index.mjs
