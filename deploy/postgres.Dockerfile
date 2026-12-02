# Refresh the upstream Postgres image's OS packages and replace the bundled
# gosu binary with one built from its tagged source using the pinned Go toolchain.
# The upstream Postgres image ships a gosu binary built with an outdated Go stdlib.
# Upstream names its 1.20 release tag `1.20`, not the Go module tag `v1.20`;
# pin the exact commit behind that release so `go install` resolves reproducibly.
FROM golang:1.26-bookworm@sha256:ea47ee45f1284d60f9cc09cb2c3bb4f508c256b640bd8bb30342ff13d1adcb52 AS gosu-build
ARG TARGETOS
ARG TARGETARCH
ENV GOBIN=/out
RUN mkdir -p "$GOBIN" \
    && CGO_ENABLED=0 GOOS=${TARGETOS} GOARCH=${TARGETARCH} \
       go install github.com/tianon/gosu@29b939aa5bd4dc588af765b8248f6e39150d2565

FROM pgvector/pgvector:pg16@sha256:484e838076e04939d27d3e176e91c86eea96236126023be8d3059761122e579f
USER root
COPY --from=gosu-build /out/gosu /usr/local/bin/gosu
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && chmod 0755 /usr/local/bin/gosu \
    && /usr/local/bin/gosu --version
