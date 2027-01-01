# syntax=docker/dockerfile:1

# Dependencies and the front end are built on the machine's own architecture:
# better-sqlite3 ships its arm64 binary, so nothing needs emulation.

FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim AS web
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
# The page carries its version, to reload when the server runs another one. Last,
# so that a new version does not install the dependencies again.
ARG OKAERI_VERSION=dev
RUN npm run build

FROM --platform=$BUILDPLATFORM node:26.15.1-trixie-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev
RUN mkdir /data

FROM node:26.15.1-trixie-slim
ARG OKAERI_VERSION=dev
ENV NODE_ENV=production \
    TZ=Europe/Paris \
    PORT=3000 \
    DATABASE_PATH=/data/okaeri.sqlite \
    OKAERI_VERSION=${OKAERI_VERSION}
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=dependencies --chown=node:node /data /data
COPY package.json ./
COPY shared ./shared
COPY server ./server
COPY --from=web /app/dist ./dist
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s \
    CMD ["node", "-e", "fetch('http://127.0.0.1:3000/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server/main.ts"]
