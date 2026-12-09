FROM node:22.12.0-alpine3.21@sha256:51eff88af6dff26f59316b6e356188ffa2c422bd3c3b76f2556a2e7e89d080bd

ENV TZ=UTC LC_ALL=C NODE_OPTIONS=
WORKDIR /work
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY assets/glass/*.mjs ./assets/glass/
COPY scripts/generate-images.js ./scripts/
ENTRYPOINT ["node", "/work/scripts/generate-images.js"]
