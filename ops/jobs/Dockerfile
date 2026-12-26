FROM node:24.24.0-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS build
WORKDIR /app
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json .npmrc ./
COPY prisma ./prisma
RUN npm ci --include=dev

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma
COPY --chmod=0555 scripts/run-account-lifecycle-cron.mjs scripts/run-security-operations-report.mjs ./scripts/

USER nonroot
# Import without invoking either scheduler. Railway selects exactly one job.
RUN ["/usr/local/bin/node", "--input-type=module", "-e", "import './scripts/run-account-lifecycle-cron.mjs'; import './scripts/run-security-operations-report.mjs'"]
CMD ["/usr/local/bin/node", "-e", "console.error('Set the scheduled service start command'); process.exit(1)"]
