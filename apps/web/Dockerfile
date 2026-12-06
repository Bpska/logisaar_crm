# syntax=docker/dockerfile:1
# Build context: repository root. Build with:
#   docker build -f apps/web/Dockerfile --build-arg VITE_API_URL=/api/v1 -t logisaar-web .

# ---- Build the SPA with Vite -------------------------------------------------
FROM node:22-alpine AS build
RUN corepack enable
ENV PNPM_HOME=/pnpm \
  PATH=/pnpm:$PATH \
  HUSKY=0 \
  CI=true
WORKDIR /repo

COPY package.json pnpm-workspace.yaml .npmrc pnpm-lock.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/shared-types/package.json packages/shared-types/
RUN pnpm install --filter web... --frozen-lockfile

COPY tsconfig.base.json ./
COPY packages/shared-types packages/shared-types
COPY apps/web apps/web

# Build-time public configuration. The default points at the nginx /api proxy,
# so the browser stays same-origin and no CORS setup is needed in production.
ARG VITE_API_URL=/api/v1
ARG VITE_WS_URL=""
ENV VITE_API_URL=$VITE_API_URL \
  VITE_WS_URL=$VITE_WS_URL
RUN pnpm --filter web build

# ---- Serve with nginx ----------------------------------------------------------
FROM nginx:alpine AS runtime
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 8080
