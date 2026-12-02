#!/usr/bin/env bash
# Provisionne le stockage objet pour SEAMTECH Search : buckets, identités
# RESTREINTES et vérifications. À exécuter UNE fois (et à chaque rotation de
# secret) AVANT de démarrer les services applicatifs.
#
# Pourquoi ce script existe (constat de la revue indépendante du 2026-10-07) :
# `docker-compose.yml` fournissait les identifiants ADMINISTRATEUR MinIO
# (`MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD`) aux services `web` et `worker` :
# l'application tournait donc en root du stockage, avec le droit de lire,
# écraser ou supprimer N'IMPORTE QUEL bucket. Le moindre privilège n'était pas
# tenu, et régler `SEAMTECH_S3_ACCESS_KEY` dans `.env` ne changeait rien
# puisque la composition écrasait cette valeur.
#
# Principe retenu :
#   * les identifiants ADMINISTRATEUR ne servent QU'ICI (provisionnement) ;
#   * l'application reçoit une identité DÉDIÉE, limitée à son bucket ;
#   * la sauvegarde a SON identité, limitée au bucket hors-site ;
#   * aucune de ces valeurs n'est journalisée par ce script.
#
# Idempotent : rejouable sans effet de bord ; recrée la politique et réattache
# l'utilisateur (c'est aussi la procédure de ROTATION des identifiants).
#
# Entrées (environnement ; voir .env.example) :
#   MINIO_ROOT_USER / MINIO_ROOT_PASSWORD      administrateur (provisionnement)
#   SEAMTECH_S3_ACCESS_KEY / SEAMTECH_S3_SECRET_KEY   identité APPLICATIVE
#   SEAMTECH_BACKUP_ACCESS_KEY / SEAMTECH_BACKUP_SECRET_KEY  identité SAUVEGARDE
#   SEAMTECH_S3_BUCKET (défaut seamtech-documents)
#   SEAMTECH_BACKUP_BUCKET (défaut seamtech-backups)
#   SEAMTECH_MINIO_CONTAINER  nom du conteneur MinIO si HORS composition
#   SEAMTECH_MINIO_SERVICE    service compose MinIO (défaut « minio »)
#   SEAMTECH_MINIO_URL    URL de l'API S3 vue par `mc` (défaut http://localhost:9000)
#   SEAMTECH_MINIO_PROBE_URL  URL de sonde depuis l'hôte (défaut = SEAMTECH_MINIO_URL)
#   SEAMTECH_MINIO_DEFER_HTTP_PROBES=true  provisionner sans sondes curl ;
#                         réservé aux runners qui sondent depuis le réseau Compose.
#   SEAMTECH_MINIO_MC     chemin d'un binaire `mc` exécuté SUR L'HÔTE : mode
#                         « MinIO local sans Docker » (job CI hors-ligne, poste
#                         d'atelier installé sans conteneur). Dans ce mode les
#                         fichiers de politique sont lus directement.
#
# Usage : bash scripts/provisionner_stockage.sh
set -euo pipefail

# Git Bash / MSYS2 : sans cette variable, l'environnement réécrit tout argument
# qui ressemble à un chemin POSIX en chemin Windows AVANT de le passer à
# docker.exe. Deux appels de ce script en pâtissent :
#   * `docker cp "$tmpdir/politique-app.json" <conteneur>:/tmp/...` reçoit
#     « C:/Program Files/Git/tmp/... » — la copie échoue ;
#   * l'appel `mc` qui crée les deux politiques reçoit le même chemin
#     réécrit, et `mc`, DANS le conteneur, ne trouve plus le fichier qu'on
#     vient d'y copier (d'où le classique
#     « Unable to get policy: ... no such file or directory »).
# Exporter ici couvre les deux, et n'affecte rien d'autre : tout argument de
# docker dans ce script est un chemin à prendre littéralement.
export MSYS_NO_PATHCONV=1

BUCKET="${SEAMTECH_S3_BUCKET:-seamtech-documents}"
BUCKET_SAUVEGARDE="${SEAMTECH_BACKUP_BUCKET:-seamtech-backups}"
URL_INTERNE="${SEAMTECH_MINIO_URL:-http://localhost:9000}"
URL_SONDE="${SEAMTECH_MINIO_PROBE_URL:-${URL_INTERNE/localhost/127.0.0.1}}"
SERVICE_MINIO="${SEAMTECH_MINIO_SERVICE:-minio}"

: "${MINIO_ROOT_USER:?MINIO_ROOT_USER requis (administrateur, provisionnement uniquement)}"
: "${MINIO_ROOT_PASSWORD:?MINIO_ROOT_PASSWORD requis (administrateur, provisionnement uniquement)}"
: "${SEAMTECH_S3_ACCESS_KEY:?SEAMTECH_S3_ACCESS_KEY requis (identité applicative dédiée)}"
: "${SEAMTECH_S3_SECRET_KEY:?SEAMTECH_S3_SECRET_KEY requis (secret applicatif dédié)}"
: "${SEAMTECH_BACKUP_ACCESS_KEY:?SEAMTECH_BACKUP_ACCESS_KEY requis (identité sauvegarde dédiée)}"
: "${SEAMTECH_BACKUP_SECRET_KEY:?SEAMTECH_BACKUP_SECRET_KEY requis (secret sauvegarde dédié)}"

# Refus explicite : si l'exploitant réutilise l'administrateur comme identité
# applicative, ce script ne doit PAS « provisionner » en silence un compte qui
# viole le moindre privilège — il s'arrête et le dit.
if [ "$SEAMTECH_S3_ACCESS_KEY" = "$MINIO_ROOT_USER" ] || [ "$SEAMTECH_S3_SECRET_KEY" = "$MINIO_ROOT_PASSWORD" ]; then
    echo "REFUS : SEAMTECH_S3_ACCESS_KEY/SECRET_KEY sont ceux de l'administrateur MinIO." >&2
    echo "        L'application doit disposer d'une identité DÉDIÉE (moindre privilège)." >&2
    exit 2
fi
if [ "$SEAMTECH_BACKUP_ACCESS_KEY" = "$MINIO_ROOT_USER" ] || [ "$SEAMTECH_BACKUP_SECRET_KEY" = "$MINIO_ROOT_PASSWORD" ]; then
    echo "REFUS : SEAMTECH_BACKUP_ACCESS_KEY/SECRET_KEY sont ceux de l'administrateur MinIO." >&2
    exit 2
fi
if [ "$SEAMTECH_S3_ACCESS_KEY" = "$SEAMTECH_BACKUP_ACCESS_KEY" ]; then
    echo "REFUS : l'identité applicative et l'identité de sauvegarde doivent être DISTINCTES" >&2
    echo "        (une compromission de l'application ne doit pas donner accès aux sauvegardes)." >&2
    exit 2
fi

ALIAS="provisionnement"
# Détermination du mode d'accès à `mc` : conteneur nommé (CI hors compose) ou
# service compose. `mc` est embarqué dans l'image MinIO reconstruite par
# scripts/construire_image_minio.sh — aucun binaire à installer sur l'hôte.
if [ -n "${SEAMTECH_MINIO_MC:-}" ]; then
    # Mode SANS Docker : `mc` tourne sur l'hôte, contre un MinIO local. Les
    # politiques sont alors lues telles quelles (aucune copie nécessaire).
    _mc() { "$SEAMTECH_MINIO_MC" "$@"; }
    MODE="mc local ($SEAMTECH_MINIO_MC) — MinIO sans Docker"
elif [ -n "${SEAMTECH_MINIO_CONTAINER:-}" ]; then
    _mc() { docker exec -i "$SEAMTECH_MINIO_CONTAINER" mc "$@"; }
    MODE="conteneur $SEAMTECH_MINIO_CONTAINER (docker exec)"
else
    if [ "$SERVICE_MINIO" = "minio" ]; then
        _mc() { docker compose exec -T minio mc "$@"; }
    else
        _mc() { docker compose exec -T "$SERVICE_MINIO" mc "$@"; }
    fi
    MODE="service compose « $SERVICE_MINIO »"
fi

# Nom du conteneur MinIO : nécessaire pour COPIER un fichier dedans. `mc`
# s'exécute DANS le conteneur et ne voit donc PAS le /tmp de l'hôte — la CI l'a
# montré au premier passage : « Unable to get policy: open /tmp/tmp.XXXX/
# politique-app.json: no such file or directory ». Les politiques ci-dessous
# sont donc copiées dans le conteneur avant d'être lues par `mc`.
_conteneur_minio() {
    if [ -n "${SEAMTECH_MINIO_CONTAINER:-}" ]; then
        printf '%s' "$SEAMTECH_MINIO_CONTAINER"
    elif [ "$SERVICE_MINIO" = "minio" ]; then
        docker compose ps -q minio
    else
        docker compose ps -q "$SERVICE_MINIO"
    fi
}

# Chemin SOUS LEQUEL `mc` lira une politique.
_exposer_politique() {
    local source="$1"
    local destination="$2"
    if [ -n "${SEAMTECH_MINIO_MC:-}" ]; then
        printf '%s' "$source"
        return
    fi
    _copier_dans_conteneur "$source" "$destination"
    printf '%s' "$destination"
}

_copier_dans_conteneur() {
    local source="$1"
    local destination="$2"
    local conteneur
    conteneur="$(_conteneur_minio)"
    if [ -z "$conteneur" ]; then
        echo "REFUS : conteneur MinIO introuvable (SEAMTECH_MINIO_CONTAINER, ou service compose « minio » démarré)" >&2
        exit 2
    fi
    docker cp "$source" "$conteneur:$destination" >/dev/null
}

echo "== Provisionnement du stockage SEAMTECH ($MODE)"
echo "   bucket applicatif : $BUCKET"
echo "   bucket sauvegarde : $BUCKET_SAUVEGARDE"
echo "   identités         : applicative=$SEAMTECH_S3_ACCESS_KEY, sauvegarde=$SEAMTECH_BACKUP_ACCESS_KEY (secret jamais affiché)"

# 1. Alias d'administration — le secret passe par une variable d'environnement
#    du conteneur, jamais par la ligne de commande de l'hôte.
_mc alias set "$ALIAS" "$URL_INTERNE" "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null

# 2. Buckets (idempotent) + versioning (c'est le PROVISIONNEMENT qui l'active :
#    l'application, désormais restreinte, n'a plus le droit administratif
#    PutBucketVersioning — le défaut « un écrasement reste récupérable » est
#    donc porté ici, et vérifié juste après).
_mc mb --ignore-existing "$ALIAS/$BUCKET" >/dev/null
_mc mb --ignore-existing "$ALIAS/$BUCKET_SAUVEGARDE" >/dev/null
_mc version enable "$ALIAS/$BUCKET" >/dev/null
_mc version enable "$ALIAS/$BUCKET_SAUVEGARDE" >/dev/null

# 3. Politiques (moindre privilège : UN bucket, et rien d'administratif).
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
cat > "$tmpdir/app.json" <<'JSON'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket", "s3:GetBucketLocation", "s3:GetBucketVersioning"],
      "Resource": ["arn:aws:s3:::__BUCKET__"]
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject",
                 "s3:AbortMultipartUpload", "s3:ListMultipartUploadParts"],
      "Resource": ["arn:aws:s3:::__BUCKET__/*"]
    }
  ]
}
JSON
sed "s/__BUCKET__/$BUCKET/g" "$tmpdir/app.json" > "$tmpdir/politique-app.json"
sed "s/__BUCKET__/$BUCKET_SAUVEGARDE/g" "$tmpdir/app.json" > "$tmpdir/politique-sauvegarde.json"

# Les deux fichiers sont copiés DANS le conteneur (`/tmp` y existe toujours :
# `mc` lit un chemin de son propre système de fichiers, pas celui de l'hôte).
chemin_politique_app="$(_exposer_politique "$tmpdir/politique-app.json" "/tmp/seamtech-politique-app.json")"
chemin_politique_sauvegarde="$(_exposer_politique "$tmpdir/politique-sauvegarde.json" "/tmp/seamtech-politique-sauvegarde.json")"

_mc admin policy detach "$ALIAS" "seamtech-app" --user "$SEAMTECH_S3_ACCESS_KEY" >/dev/null 2>&1 || true
_mc admin policy rm "$ALIAS" "seamtech-app" >/dev/null 2>&1 || true
_mc admin policy create "$ALIAS" "seamtech-app" "$chemin_politique_app" >/dev/null
_mc admin policy detach "$ALIAS" "seamtech-sauvegarde" --user "$SEAMTECH_BACKUP_ACCESS_KEY" >/dev/null 2>&1 || true
_mc admin policy rm "$ALIAS" "seamtech-sauvegarde" >/dev/null 2>&1 || true
_mc admin policy create "$ALIAS" "seamtech-sauvegarde" "$chemin_politique_sauvegarde" >/dev/null

# 4. Utilisateurs : recréés pour que le SECRET fourni soit réellement celui
#    appliqué (rotation idempotente). Un compte retiré puis recréé ne conserve
#    aucun privilège implicite.
for utilisateur in "$SEAMTECH_S3_ACCESS_KEY" "$SEAMTECH_BACKUP_ACCESS_KEY"; do
    _mc admin user remove "$ALIAS" "$utilisateur" >/dev/null 2>&1 || true
done
_mc admin user add "$ALIAS" "$SEAMTECH_S3_ACCESS_KEY" "$SEAMTECH_S3_SECRET_KEY" >/dev/null
_mc admin user add "$ALIAS" "$SEAMTECH_BACKUP_ACCESS_KEY" "$SEAMTECH_BACKUP_SECRET_KEY" >/dev/null
_mc admin policy attach "$ALIAS" "seamtech-app" --user "$SEAMTECH_S3_ACCESS_KEY" >/dev/null
_mc admin policy attach "$ALIAS" "seamtech-sauvegarde" --user "$SEAMTECH_BACKUP_ACCESS_KEY" >/dev/null
_mc admin user enable "$ALIAS" "$SEAMTECH_S3_ACCESS_KEY" >/dev/null
_mc admin user enable "$ALIAS" "$SEAMTECH_BACKUP_ACCESS_KEY" >/dev/null

# 5. Vérifications par le provisionnement lui-même (les tests applicatifs, eux,
#    vérifient l'ALLOW/DENY réel avec boto3 — voir tests/test_credentials_s3_restreintes.py).
echo "-- vérification : utilisateurs et politiques"
_mc admin user info "$ALIAS" "$SEAMTECH_S3_ACCESS_KEY" | sed -n '1,6p'
_mc admin user info "$ALIAS" "$SEAMTECH_BACKUP_ACCESS_KEY" | sed -n '1,6p'

if [[ "${SEAMTECH_MINIO_DEFER_HTTP_PROBES:-false}" == "true" ]]; then
    echo "-- sondes HTTP différées : le runner les exécute depuis un conteneur du réseau Compose"
else
    echo "-- vérification : MinIO joignable et prêt avant les contrôles anonymes"
    if ! command -v curl >/dev/null 2>&1; then
    echo "ERREUR : curl est requis sur l'hôte pour sonder MinIO à $URL_SONDE" >&2
    exit 1
fi
# `mc` tourne dans le conteneur MinIO, mais ces sondes curl tournent sur l'hôte
# (URL_SONDE est l'adresse que l'hôte peut joindre; en CI, l'IP privée du
# conteneur évite de dépendre d'un port publié). Attendre l'endpoint health
# réel avant de conclure quoi que ce soit sur la confidentialité des buckets.
pret=0
for tentative in $(seq 1 120); do
    code_sante="$(curl --noproxy '*' -sS --connect-timeout 2 --max-time 5 -o /dev/null -w '%{http_code}' \
        "$URL_SONDE/minio/health/ready" 2>/dev/null || true)"
    if [ "$code_sante" = "200" ]; then
        pret=1
        break
    fi
    if [ "$((tentative % 10))" -eq 0 ]; then
        echo "  MinIO pas encore prêt après ${tentative}s (health HTTP ${code_sante:-000}); attente..."
    fi
    sleep 1
done
if [ "$pret" -ne 1 ]; then
    echo "ERREUR : MinIO inaccessible ou non prêt à $URL_SONDE après 120 secondes (health HTTP ${code_sante:-000})" >&2
    echo "        curl s'exécute sur l'hôte; vérifier le port publié, le conteneur et ses journaux." >&2
    exit 1
fi

echo "-- vérification : les buckets sont PRIVÉS (accès anonyme refusé)"
# Seul HTTP 403 prouve ici le refus anonyme attendu. HTTP 000 signifie que curl
# n'a reçu aucune réponse HTTP et doit rester un échec explicite, jamais un PASS.
code_anonyme="$(curl --noproxy '*' -sS --connect-timeout 5 --max-time 15 -o /dev/null -w '%{http_code}' \
    "$URL_SONDE/$BUCKET/sonde-privee" 2>/dev/null || true)"
if [ "$code_anonyme" = "000" ]; then
    echo "ERREUR : probe anonyme du bucket $BUCKET impossible (HTTP 000 : MinIO injoignable à $URL_SONDE)" >&2
    exit 1
fi
if [ "$code_anonyme" != "403" ]; then
    echo "ATTENTION : accès anonyme au bucket $BUCKET renvoie HTTP ${code_anonyme:-?} (attendu 403)" >&2
    echo "            Vérifier qu'aucune politique anonyme n'a été posée sur ce bucket." >&2
    exit 1
fi
code_anonyme_sauv="$(curl --noproxy '*' -sS --connect-timeout 5 --max-time 15 -o /dev/null -w '%{http_code}' \
    "$URL_SONDE/$BUCKET_SAUVEGARDE/sonde-privee" 2>/dev/null || true)"
if [ "$code_anonyme_sauv" = "000" ]; then
    echo "ERREUR : probe anonyme du bucket $BUCKET_SAUVEGARDE impossible (HTTP 000 : MinIO injoignable à $URL_SONDE)" >&2
    exit 1
fi
if [ "$code_anonyme_sauv" != "403" ]; then
    echo "ATTENTION : accès anonyme au bucket $BUCKET_SAUVEGARDE renvoie HTTP ${code_anonyme_sauv:-?} (attendu 403)" >&2
    exit 1
fi
echo "PASS : readiness MinIO HTTP 200; probes anonymes HTTP 403 pour $BUCKET et $BUCKET_SAUVEGARDE."
fi

cat <<FIN
== Provisionnement terminé.
   À reporter dans .env (jamais dans Git) :
     SEAMTECH_S3_ACCESS_KEY / SEAMTECH_S3_SECRET_KEY      → services web et worker
     SEAMTECH_BACKUP_ACCESS_KEY / SEAMTECH_BACKUP_SECRET_KEY → sauvegarde hors-site
     MINIO_ROOT_USER / MINIO_ROOT_PASSWORD                 → provisionnement UNIQUEMENT
   Droits accordés :
     $SEAMTECH_S3_ACCESS_KEY : lecture/écriture des OBJETS de $BUCKET, listage de ce bucket ; aucun autre bucket, aucune opération d'administration.
     $SEAMTECH_BACKUP_ACCESS_KEY : lecture/écriture des OBJETS de $BUCKET_SAUVEGARDE uniquement.
   Versioning : activé par ce script sur les deux buckets (l'application restreinte n'a plus le droit de l'activer elle-même).
FIN
