FROM node:24-trixie-slim AS manifests
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/core/package.json packages/core/
COPY packages/server/package.json packages/server/
COPY packages/web/package.json packages/web/

FROM manifests AS build
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
RUN npm run build

FROM manifests AS deps
RUN npm ci --omit=dev --workspace @doeshka/server --no-audit --no-fund

FROM node:24-trixie-slim
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    MIGRATIONS_DIR=/app/drizzle \
    WEB_DIR=/app/web
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/packages/server/dist dist
COPY --from=build /app/packages/web/dist web
COPY packages/server/drizzle drizzle
COPY packages/server/package.json package.json
USER node
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/main.js"]
