# syntax=docker/dockerfile:1
# Build context: repository root. Build with:
#   docker build -f apps/api/Dockerfile -t logisaar-api .

FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat \
  && corepack enable
ENV PNPM_HOME=/pnpm \
  PATH=/pnpm:$PATH \
  HUSKY=0 \
  CI=true
WORKDIR /repo

# ---- Dependencies (cached until manifests or lockfile change) ----------------
FROM base AS deps
COPY package.json pnpm-workspace.yaml .npmrc pnpm-lock.yaml ./
COPY patches patches
COPY apps/api/package.json apps/api/
COPY packages/shared-types/package.json packages/shared-types/
RUN pnpm install --filter api... --frozen-lockfile

# ---- Build -------------------------------------------------------------------
FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared-types packages/shared-types
COPY apps/api apps/api
# Prisma 6 engine-less client (config: apps/api/prisma.config.ts); no engine downloads.
RUN pnpm --filter api prisma:generate \
  && pnpm --filter api build

# ---- Runtime -----------------------------------------------------------------
# The full workspace (with production build output and Prisma client) is kept so
# that the Prisma CLI is available for `prisma migrate deploy` at container start.
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
EXPOSE 4000
USER node
CMD ["node", "dist/main.js"]
