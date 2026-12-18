FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY tools/api-types/package.json ./tools/api-types/package.json
RUN npm ci --omit=dev --workspaces=false --ignore-scripts=false --no-audit --no-fund

FROM node:26.15.1-bookworm-slim@sha256:7aca44a7e957ff8170d0ea1fcfdc4c5828cd31927abd829007d4e5b668ad207e AS build

WORKDIR /app

COPY package.json package-lock.json ./
COPY tools/api-types/package.json ./tools/api-types/package.json
RUN npm config set ignore-scripts false && npm ci

COPY . .

ARG MONGO_URI
ENV MONGO_URI=$MONGO_URI

RUN npm run build

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS filesystem
# Keep the package database and the shell/archive utilities used by deploy.py.
RUN apk --root /runtime --initdb --no-cache --no-scripts \
	--repositories-file /etc/apk/repositories --keys-dir /etc/apk/keys add \
	alpine-release musl libatomic libstdc++ ca-certificates-bundle oils-for-unix-binsh tar gzip '!busybox' \
	&& mkdir -p /runtime/app/uploads/images /runtime/tmp \
	&& chmod 1777 /runtime/tmp \
	&& chown -R node:node /runtime/app/uploads \
	&& cp /etc/passwd /etc/group /runtime/etc/

FROM node:26.15.1-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS app-files
WORKDIR /app
COPY package.json ./
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY scripts/create-user.js ./scripts/
COPY --from=build /app/src/lib/server/login/policy.js ./src/lib/server/login/policy.js
# The protected VPS checkout uses mode 0600; keep root ownership and grant the node group read access.
RUN chgrp -R node /app && chmod -R g+rX /app

FROM scratch AS runtime
COPY --from=filesystem /runtime/ /
COPY --from=filesystem /usr/local/bin/node /usr/local/bin/node
ENV PATH=/usr/local/bin:/usr/bin:/bin

ARG SOURCE_REVISION=unknown
LABEL org.opencontainers.image.revision=$SOURCE_REVISION

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --from=app-files /app ./

EXPOSE 3000

USER node

CMD ["node", "build"]
