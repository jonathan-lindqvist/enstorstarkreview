# Pinned Node for generating the glass SVGs. Used by the Makefile.
# The digest pins the exact image, so every machine runs the same Node build.
# Changing it changes SHA256SUMS: run `make lock` and review the output diff.
FROM node:22.12.0-alpine3.21@sha256:51eff88af6dff26f59316b6e356188ffa2c422bd3c3b76f2556a2e7e89d080bd

ENV TZ=UTC LC_ALL=C NODE_OPTIONS=
WORKDIR /src
ENTRYPOINT ["node"]
