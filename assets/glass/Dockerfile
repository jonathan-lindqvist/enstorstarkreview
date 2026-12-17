FROM node:22.23.0-alpine3.23@sha256:35e2f96595091599e7c1fb0b61049e17d8478997b2aa13db51ad7995299fe55a

ENV TZ=UTC LC_ALL=C NODE_OPTIONS=
WORKDIR /work
COPY package.json package-lock.json .npmrc ./
COPY tools/api-types/package.json ./tools/api-types/package.json
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY assets/glass/*.mjs ./assets/glass/
COPY scripts/generate-images.js ./scripts/
ENTRYPOINT ["node", "/work/scripts/generate-images.js"]
