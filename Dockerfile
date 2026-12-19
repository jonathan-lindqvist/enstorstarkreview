FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS dependencies
WORKDIR /app
COPY package.json bun.lock bunfig.toml ./
COPY tools/api-types/package.json ./tools/api-types/package.json
RUN bun install --frozen-lockfile --ignore-scripts --production --filter enstorstarkreview

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8 AS build

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
COPY tools/api-types/package.json ./tools/api-types/package.json
RUN bun install --frozen-lockfile --ignore-scripts

COPY . .

ARG MONGO_URI
ENV MONGO_URI=$MONGO_URI

RUN bun run build && bun build scripts/create-user.js --target=bun --packages=external --outdir=/cli

FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS filesystem
# Keep the package database and the shell/archive utilities used by deploy.py.
RUN apk --root /runtime --initdb --no-cache --no-scripts \
	--repositories-file /etc/apk/repositories --keys-dir /etc/apk/keys add \
	alpine-release musl libatomic libstdc++ ca-certificates-bundle oils-for-unix-binsh tar gzip '!busybox' \
	&& mkdir -p /runtime/app/uploads/images /runtime/tmp \
	&& chmod 1777 /runtime/tmp \
	&& chown -R 1000:1000 /runtime/app/uploads
COPY --from=dependencies /etc/passwd /etc/group /runtime/etc/

FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645 AS app-files
WORKDIR /app
COPY package.json ./
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /cli/create-user.js ./scripts/
# The protected VPS checkout uses mode 0600; keep root ownership and grant the bun group read access.
RUN chgrp -R bun /app && chmod -R g+rX /app

FROM scratch AS runtime
COPY --from=filesystem /runtime/ /
COPY --from=dependencies /usr/local/bin/bun /usr/local/bin/bun
ENV PATH=/usr/local/bin:/usr/bin:/bin

ARG SOURCE_REVISION=unknown
LABEL org.opencontainers.image.revision=$SOURCE_REVISION

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --from=app-files /app ./

EXPOSE 3000

USER bun

CMD ["bun", "build/index.js"]
