FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS build
WORKDIR /app
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json .npmrc ./
COPY prisma ./prisma
RUN npm ci --include=dev

COPY . .
# Only browser-public settings belong in the build.
ARG NEXT_PUBLIC_CAPTCHA_ENABLED
ARG NEXT_PUBLIC_CAPTCHA_PROVIDER
ARG NEXT_PUBLIC_CAPTCHA_SITE_KEY
ARG NEXT_PUBLIC_HCAPTCHA_SITE_KEY
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && npm run runtime:prune \
    && rm -rf .next/cache && mkdir .next/cache \
    && chmod -R a+rX .next public node_modules && chmod a+r next.config.js package.json

# Set ownership on the directory itself, not only the files copied inside it.
RUN chown 65532:65532 .next/cache

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd AS base

FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS pdf
COPY --from=base /var/lib/dpkg/status.d/ /base-packages/
COPY ops/web/ghostscript.sh /ghostscript.sh
RUN sh /ghostscript.sh

FROM base AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=pdf /runtime/ /
# Resolve the libgs-common iccprofiles symlink required by pdfwrite.
COPY --from=pdf /usr/share/color/icc/ghostscript/ /usr/share/color/icc/ghostscript/
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/public ./public
COPY --from=build /app/next.config.js /app/package.json ./
COPY --from=build /app/.next ./.next
COPY --chmod=0555 ops/web/check-runtime.mjs ./check-runtime.mjs
USER nonroot
RUN ["/usr/local/bin/node", "check-runtime.mjs"]
CMD ["/usr/local/bin/node", "node_modules/next/dist/bin/next", "start"]
