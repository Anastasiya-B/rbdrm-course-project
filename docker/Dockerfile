# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS dependencies

WORKDIR /app

# Only the workspace manifests are needed to resolve and install dependencies.
# Frontend sources and dependencies are never copied into backend images.
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN if [ -s /run/secrets/npm_token ]; then \
      npm config set //registry.npmjs.org/:_authToken "$(cat /run/secrets/npm_token)"; \
    fi && \
    npm ci --omit=dev --workspace=backend && \
    npm cache clean --force && \
    mkdir -p backend/node_modules


FROM node:22-bookworm-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/

RUN if [ -s /run/secrets/npm_token ]; then \
      npm config set //registry.npmjs.org/:_authToken "$(cat /run/secrets/npm_token)"; \
    fi && \
    npm ci --workspace=backend

COPY backend/tsconfig.json backend/tsconfig.build.json ./backend/
COPY backend/src ./backend/src

RUN npm run build --workspace=backend


FROM gcr.io/distroless/nodejs22-debian12:nonroot AS runtime

# The backend workspace is the runtime working directory so that relative
# paths and "dist/main.js" behave as before the monorepo migration.
WORKDIR /app/backend

ENV NODE_ENV=production

# Hoisted dependencies live in /app/node_modules; workspace-local ones
# (if npm could not hoist them) live in /app/backend/node_modules.
COPY --from=dependencies --chown=65532:65532 /app/node_modules /app/node_modules
COPY --from=dependencies --chown=65532:65532 /app/backend/node_modules ./node_modules
COPY --from=build --chown=65532:65532 /app/backend/dist ./dist
COPY --chown=65532:65532 backend/package.json ./

USER 65532:65532

CMD ["dist/main.js"]
