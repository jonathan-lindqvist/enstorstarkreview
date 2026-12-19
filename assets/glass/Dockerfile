FROM oven/bun:1.5.0-alpine@sha256:7e147893b5d516a55e86dddb9e2613c9ff255533f43d88ae870f5fc86e897645

ENV TZ=UTC LC_ALL=C NODE_OPTIONS=
WORKDIR /work
COPY package.json bun.lock ./
COPY tools/api-types/package.json ./tools/api-types/package.json
RUN bun install --frozen-lockfile --ignore-scripts --production --filter enstorstarkreview
COPY assets/glass/*.mjs ./assets/glass/
COPY scripts/generate-images.js ./scripts/
ENTRYPOINT ["bun", "/work/scripts/generate-images.js"]
