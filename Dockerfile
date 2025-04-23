# Multi-stage build for the Node apps (api, worker, migrate) and the static web app.
# Build one target: docker build --target api .

FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY packages/einvoice/package.json packages/einvoice/
COPY packages/shared/package.json packages/shared/
COPY packages/core/package.json packages/core/
COPY packages/core/prisma packages/core/prisma
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN npx prisma generate --schema packages/core/prisma/schema.prisma \
  && npm run build -w @erechnung/einvoice \
  && npm run build -w @erechnung/shared \
  && npm run build -w @erechnung/core \
  && npm run build -w @erechnung/api \
  && npm run build -w @erechnung/worker \
  && npm run build -w @erechnung/web

# Runtime image shared by api, worker and migrate (they differ only in the command).
FROM node:22-bookworm-slim AS node-runtime
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl && rm -rf /var/lib/apt/lists/* \
  && useradd --system --create-home app
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/packages packages
COPY --from=build /app/apps/api/package.json apps/api/package.json
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/worker/package.json apps/worker/package.json
COPY --from=build /app/apps/worker/dist apps/worker/dist
COPY scripts scripts
USER app

FROM node-runtime AS api
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=10 CMD curl -sf http://127.0.0.1:3000/health || exit 1
CMD ["node", "apps/api/dist/main.js"]

FROM node-runtime AS worker
CMD ["node", "apps/worker/dist/main.js"]

FROM node-runtime AS migrate
CMD ["node", "scripts/db-setup.mjs"]

FROM nginx:1.27-alpine AS web
COPY infra/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
