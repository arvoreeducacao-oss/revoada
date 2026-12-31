FROM node:22-bookworm-slim AS web
RUN corepack enable
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/desktop/package.json apps/desktop/
RUN pnpm install --frozen-lockfile --filter @parrot/desktop... --prod=false
COPY packages/shared packages/shared
COPY apps/desktop apps/desktop
COPY scripts scripts
COPY assets/deepfilternet3 assets/deepfilternet3
RUN node scripts/fetch-deepfilternet3.mjs && pnpm --filter @parrot/desktop build:web && node scripts/precompress-web.mjs apps/desktop/out/web

FROM node:22-bookworm-slim AS base
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile --filter @parrot/server... --prod=false
COPY packages/shared packages/shared
COPY apps/server apps/server
COPY --from=web /app/apps/desktop/out/web /app/web
ENV NODE_ENV=production
ENV DB_PATH=/data/parrot.db
ENV WEB_DIR=/app/web
VOLUME /data
EXPOSE 4000
CMD ["pnpm", "--filter", "@parrot/server", "start"]
