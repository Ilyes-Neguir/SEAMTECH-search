#!/usr/bin/env bash
# Construit l'image MinIO locale attendue par docker-compose.yml et la CI.
#
# Pourquoi ce script existe (constats du 2026-09-24, reproductibles) :
#   * docker.io/minio/minio  — retiré de Docker Hub le 2026-09-11 (voir
#     commentaire de docker-compose.yml) ;
#   * quay.io/minio/minio   — « Repository not found » (dépôt supprimé le
#     2026-09-24 : signature exacte d'un dépôt retiré, pas d'un rate-limit —
#     redis/nginx se tiraient en parallèle) ;
#   * dl.min.io             — « 410 Gone — The open-source MinIO Server ...
#     archived and no longer maintained ... These files are no longer served
#     from this site. » ;
#   * github.com/minio/minio — archivé le 2026-04-25 (lecture seule), mais les
#     sources des tags RELEASE.* restent publiques.
# Consigne des auteurs (notes de RELEASE.2025-10-15) : « clone the source and
# build the latest container ». Le tag épinglé ci-dessous est maintenu au-delà
# de l'image historique afin d'embarquer les corrections de sécurité upstream;
# les CI d'intégration, de sauvegarde et de production valident cette source.
#
# Produit : l'image locale seamtech-minio:local (la CI peut la retagger
# avec MINIO_IMAGE). Elle n'est pas tirée d'un registre : le serveur et mc sont
# compilés depuis les tags Git officiels, avec les images de build épinglées par
# scripts/pin-digests.sh. L'image contient
# minio + mc et l'entrypoint officiel (dockerscripts/docker-entrypoint.sh) ;
# l'alias « local » est préconfiguré pour le healthcheck compose
# `mc ready local` (sonde de disponibilité, non tributaire des identifiants).
#
# Usage : bash scripts/construire_image_minio.sh   (docker + réseau requis)
set -euo pipefail

# Le tag MinIO suit la dernière release source archivée nécessaire pour corriger
# CVE-2025-62506 ; MC_TAG reste épinglé à la release officielle validée. Les
# tests/test_construire_image_minio.py protègent le format et l'image produite.
MINIO_TAG="${MINIO_TAG:-RELEASE.2025-10-15T17-29-55Z}"
MC_TAG="${MC_TAG:-RELEASE.2025-08-13T08-35-41Z}"
IMAGE="${MINIO_IMAGE:-seamtech-minio:local}"

TRAVAIL="$(mktemp -d)"
trap 'rm -rf "$TRAVAIL"' EXIT

# Certaines étapes dépendent du RÉSEAU (clones GitHub, images de base Docker
# Hub) : un incident transitoire ne doit pas faire échouer un job de recette
# (constaté au run 37640455508, étape « Build MinIO image from archived
# sources » en échec — 2 minutes perdues, aucune cause lisible). On réessaie
# donc un nombre BORNE de fois, en disant chaque tentative ; si toutes
# échouent, le script échoue toujours (aucune vérification n'est relâchée :
# l'image doit exister et passer le fumigène).
_reessayer() {
    local description="$1"
    shift
    local tentative journal="$TRAVAIL/derniere-commande.log" detail
    for tentative in 1 2 3; do
        if "$@" 2>&1 | tee "$journal"; then
            return 0
        fi
        echo "  tentative ${tentative}/3 échouée : ${description}" >&2
        sleep $((tentative * 5))
    done
    # GitHub annotations surface the actionable tail even where job-log
    # downloads are unavailable to the operator running this pre-flight.
    detail="$(tail -n 60 "$journal" | tr '\n' ' ' | cut -c 1-3500)"
    detail="${detail//'%'/'%25'}"
    detail="${detail//$'\r'/'%0D'}"
    detail="${detail//$'\n'/'%0A'}"
    echo "::error title=MinIO build failed (${description})::${detail}" >&2
    return 1
}

echo "Clonage des sources officielles archivées (minio ${MINIO_TAG}, mc ${MC_TAG})…"
_reessayer "clone minio" git clone --depth 1 --branch "$MINIO_TAG" https://github.com/minio/minio "$TRAVAIL/minio"
_reessayer "clone mc" git clone --depth 1 --branch "$MC_TAG" https://github.com/minio/mc "$TRAVAIL/mc"

echo "Construction de ${IMAGE}…"
# Le Dockerfile est écrit DANS le dossier de travail (et non passé par stdin) :
# un retry ne peut pas relire un heredoc déjà consommé.
cat > "$TRAVAIL/Dockerfile" <<'DOCKERFILE'
# Readable tag retained alongside the immutable multi-arch digest pin.
FROM golang:1.26-bookworm@sha256:ea47ee45f1284d60f9cc09cb2c3bb4f508c256b640bd8bb30342ff13d1adcb52 AS construction
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY minio/ /src/minio/
COPY mc/ /src/mc/
# The archived upstream tags predate fix releases for these three Go modules.
# Pin patched, API-compatible versions in BOTH binaries before compiling.
RUN for module in /src/minio /src/mc; do \
      cd "$module"; \
      go mod edit \
        -require=golang.org/x/crypto@v0.55.0 \
        -require=golang.org/x/net@v0.62.0 \
        -require=golang.org/x/text@v0.41.0 \
        -require=google.golang.org/grpc@v1.83.2 \
        -require=github.com/apache/thrift@v0.24.0 \
        -require=github.com/buger/jsonparser@v1.1.2 \
        -require=github.com/go-jose/go-jose/v4@v4.1.6 \
        -require=github.com/rabbitmq/amqp091-go@v1.13.0 \
        -require=github.com/prometheus/prometheus@v0.311.3 \
        -require=github.com/klauspost/compress@v1.18.7; \
      go mod tidy; \
      go get ./cmd; \
      go mod tidy; \
    done
RUN cd /src/minio && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -tags kqueue -trimpath -o /out/minio .
RUN cd /src/mc && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -tags kqueue -trimpath -o /out/mc .

# Readable tag retained alongside the immutable multi-arch digest pin.
FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e
COPY --from=construction /out/minio /usr/bin/minio
COPY --from=construction /out/mc /usr/bin/mc
COPY minio/dockerscripts/docker-entrypoint.sh /usr/bin/docker-entrypoint.sh
# The pinned base predates Debian security updates in zlib, zstd and PAM.
# Refresh packages during image construction; keep the published base digest pinned.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && chmod 0755 /usr/bin/minio /usr/bin/mc /usr/bin/docker-entrypoint.sh \
    && /usr/bin/mc alias set local http://localhost:9000 "" "" --api s3v4
ENTRYPOINT ["/usr/bin/docker-entrypoint.sh"]
VOLUME ["/data"]
CMD ["minio"]
DOCKERFILE
if [[ -n "${MINIO_PLATFORM:-}" ]]; then
    _reessayer "docker buildx build ${IMAGE} (${MINIO_PLATFORM})" \
        docker buildx build --platform "$MINIO_PLATFORM" --load -t "$IMAGE" -f "$TRAVAIL/Dockerfile" "$TRAVAIL"
else
    _reessayer "docker build ${IMAGE}" docker build -t "$IMAGE" -f "$TRAVAIL/Dockerfile" "$TRAVAIL"
fi

# Fumigène : les binaires de l'image répondent et l'alias « local » (requis par
# le healthcheck compose `mc ready local`) est bien présent. Aucun pipeline vers
# `grep -q` ici : sous `set -o pipefail`, grep -q sortant au premier match
# envoyait SIGPIPE à `docker run` (exit 141, course aléatoire constatée en CI).
docker run --rm --entrypoint /usr/bin/minio "$IMAGE" --help >/dev/null
alias_list="$(docker run --rm --entrypoint /usr/bin/mc "$IMAGE" alias list 2>&1)"
echo "$alias_list"
case "$alias_list" in
  *local*) : ;;
  *)
    echo "alias local absent de l'image reconstruite — le healthcheck compose échouerait" >&2
    exit 1
    ;;
esac

echo "Image ${IMAGE} prête (minio ${MINIO_TAG} + mc ${MC_TAG}, sources officielles archivées)."
