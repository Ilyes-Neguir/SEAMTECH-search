from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

from pydantic import BaseModel, Field, field_validator, model_validator


def default_config_path(project_root: str | Path | None = None) -> Path:
    root = Path(project_root).resolve() if project_root is not None else Path(__file__).resolve().parents[1]
    config_dir = root / "config"
    config_file = config_dir / "config.json"
    # Fail loudly if config.json is missing — do not silently fall back to example (booby trap in prod)
    if not config_file.exists():
        raise FileNotFoundError(
            f"Configuration file not found: {config_file}. "
            f"Copy {config_dir / 'config.example.json'} to {config_file} and edit it, "
            f"or set SEAMTECH_ROOT_PATHS and other env vars."
        )
    return config_file


# Caractères INTERDITS tels quels dans la partie identifiants d'une URL de
# connexion (`postgresql://utilisateur:MOTDEPASSE@hôte`,
# `redis://:MOTDEPASSE@hôte`). Un secret généré en base64 peut contenir « / »
# (et « + ») : inséré tel quel, le « / » casse la lecture de l'URL — côté Redis
# il devient le sélecteur de base, côté libpq les identifiants deviennent
# ambigus. On préfère un refus EXPLICITE à la construction, avec le remède,
# plutôt qu'une erreur de connexion incompréhensible au démarrage.
_CARACTERES_URL_A_ENCODER = {"/", "@", "?", "#"}
# « % » n'est PAS interdit : c'est le caractère d'échappement lui-même. Il n'est
# accepté que dans un échappement VALIDE (« %2F ») — un « % » suivi d'autre chose
# est une séquence invalide, que libpq refuse au démarrage avec un message obscur.
_HEXADECIMAL = set("0123456789abcdefABCDEF")


def motif_mot_de_passe_non_encode(url: str) -> str | None:
    """Décrit pourquoi ``url`` porte un mot de passe non encodé (ou None).

    Ne prétend PAS valider l'URL : seulement détecter l'erreur réelle de mise en
    service — un secret base64 collé tel quel dans une URL de connexion.
    """
    if "://" not in url:
        return None
    reste = url.split("://", 1)[1]
    autorite = reste.split("/", 1)[0]
    if "@" in reste and "@" not in autorite:
        return "un « / » non encodé dans la partie identifiants"
    if autorite.count("@") > 1:
        return "un « @ » non encodé dans le mot de passe (il doit être %40)"
    if "@" not in autorite:
        return None
    userinfo = autorite.rsplit("@", 1)[0]
    if ":" not in userinfo:
        return None
    mot_de_passe = userinfo.split(":", 1)[1]
    fautifs = sorted({caractere for caractere in mot_de_passe if caractere in _CARACTERES_URL_A_ENCODER})
    if fautifs:
        return f"le caractère {', '.join(repr(c) for c in fautifs)} non encodé dans le mot de passe"
    if any(caractere.isspace() or not caractere.isprintable() for caractere in mot_de_passe):
        return "un caractère blanc ou non imprimable dans le mot de passe"
    index = 0
    while index < len(mot_de_passe):
        if mot_de_passe[index] == "%":
            suit = mot_de_passe[index + 1 : index + 3]
            if len(suit) != 2 or not set(suit) <= _HEXADECIMAL:
                return "un échappement « % » invalide (attendu « %XX », par exemple « %2F »)"
            index += 3
            continue
        index += 1
    return None


class AppConfig(BaseModel):
    root_paths: list[Path] = Field(min_length=1)
    database_path: Path = Path("data/search.db")
    database_url: str | None = None
    host: str = "127.0.0.1"
    port: int = Field(default=8000, ge=1, le=65535)
    excluded_names: set[str] = Field(default_factory=set)
    excluded_extensions: set[str] = Field(default_factory=set)
    max_extract_chars: int = Field(default=200_000, ge=1_000, le=2_000_000)
    max_file_size_bytes: int = Field(default=512 * 1024 * 1024, ge=1)
    extraction_timeout_seconds: int = Field(default=60, ge=1, le=3_600)
    enable_legacy_office: bool = False
    libreoffice_command: str = "soffice"
    enable_ocr: bool = False
    tesseract_command: str = "tesseract"
    ocrmypdf_command: str = "ocrmypdf"
    external_extraction_timeout_seconds: int = Field(default=120, ge=1, le=3_600)
    external_extractors: dict[str, list[str]] = Field(default_factory=dict)
    allow_network_access: bool = False
    auth_token: str | None = None
    behind_tls_proxy: bool = False
    # Hôtes publics autorisés (validation de l'en-tête Host, défense contre
    # l'injection d'hôte). Vide = aucun contrôle (développement local) ; en
    # production derrière Cloudflare, renseigner le domaine public
    # (SEAMTECH_ALLOWED_HOSTS, séparés par des virgules).
    allowed_hosts: list[str] = Field(default_factory=list)
    rate_limit_per_minute: int = Field(default=600, ge=1)

    # Retention settings
    reports_retention_days: int = Field(default=90, ge=1)
    staged_retention_days: int = Field(default=7, ge=1)
    audit_retention_days: int = Field(default=365, ge=1)
    min_free_bytes: int = Field(default=1024 * 1024 * 1024, ge=0)

    # Storage backend selection: "s3" (MinIO / Cloudflare R2 / AWS S3) or "local"
    storage_backend: str = Field(default="s3")

    # S3 / MinIO / Cloudflare R2 settings
    s3_endpoint_url: str | None = None
    s3_bucket: str = Field(default="seamtech-documents")
    s3_access_key: str | None = None
    s3_secret_key: str | None = None
    s3_region: str = Field(default="us-east-1")
    s3_force_path_style: bool = True
    s3_prefix: str = ""
    delete_local_after_upload: bool = False

    # Redis settings
    redis_url: str | None = None

    # Sessions nominatives (Lot 0a — invalidation côté serveur, OWASP A07).
    # Durées CONTRÔLÉES CÔTÉ SERVEUR (base + registre Redis), jamais par le
    # seul cookie : expiration ABSOLUE en heures et timeout d'INACTIVITÉ en
    # minutes (défauts figés par le plan directeur : 8 h / 30 min).
    session_hours: int = Field(default=8, ge=1, le=24 * 30)
    session_idle_minutes: int = Field(default=30, ge=1, le=24 * 60)
    # Lot 1 : séparation demandeur/décideur. Le défaut est fermé : un
    # approbateur ne peut pas décider sa propre demande. L'activation est un
    # choix d'exploitation explicite pour un atelier ne comptant qu'un seul
    # approbateur ; elle supprime cette séparation et doit rester visible.
    allow_self_approval: bool = False
    # Exiger le registre Redis des sessions même si redis_url vient d'ailleurs
    # que l'environnement. La composition de production configure toujours
    # Redis : sans URL joignable, la connexion échoue en 503 (fail-closed).
    require_redis_sessions: bool = False
    # Exiger une acceptation DURABLE : quand vrai, une API sans Redis joignable
    # refuse le job (503) au lieu de le garder en mémoire. Défaut False pour ne
    # pas casser les postes de développement ; la composition de production le
    # passe à true, et un repli mémoire est alors toujours ANNONCÉ dans la
    # réponse 202 (`durability: "process_memory"`).
    #: Relecture de chaque objet après envoi (empreinte recalculée sur les
    #: octets stockés). C'est la SEULE preuve d'intégrité côté fournisseur :
    #: une métadonnée envoyée par l'application ne prouve rien. La désactiver
    #: n'accélère pas « sans risque » — elle interdit la purge locale, puisque
    #: plus rien ne prouve que l'objet stocké est le bon.
    storage_verify_reread: bool = True
    require_durable_queue: bool = False
    #: Le poste DOIT annoncer la révision de fiche qu'il a lue pour ÉCRIRE
    #: (correction) comme pour DÉCIDER (validation, rejet, réouverture).
    #: Quand c'est vrai — le défaut — une requête sans révision est REFUSÉE
    #: (428) au lieu d'être appliquée sans protection : « la révision n'a pas
    #: pu être lue côté poste » ne doit jamais devenir « écriture non
    #: protégée ». Défaut True partout, y compris sur les postes sans
    #: PostgreSQL/S3 : la désactiver n'est légitime que pour un script ancien
    #: identifié, JAMAIS pour l'écran d'atelier (qui envoie toujours la
    #: révision qu'il affiche).
    require_revision: bool = True
    #: Endpoint S3 **joignable par les navigateurs des postes de l'atelier**
    #: (par exemple le nom public du service MinIO de l'atelier). Vide par défaut : dans ce
    #: cas les téléchargements sont servis par l'API (proxy authentifié), parce
    #: qu'une redirection présignée vers l'endpoint interne du réseau des
    #: conteneurs n'est résolvable depuis aucun poste. Ne renseigner cette
    #: variable que si l'endpoint est réellement exposé sur le réseau de
    #: l'atelier ET en HTTPS si les navigateurs y accèdent.
    s3_public_endpoint_url: str | None = None
    # Durée de vie du verrou (claim) d'une tâche : au-delà, un worker muet est
    # considéré mort et sa tâche est reprise. À majorer sur un serveur lent.
    task_claim_ttl_seconds: int = Field(default=300, ge=15)
    # Nombre de tentatives avant lettre morte (le job reste visible, jamais perdu).
    max_task_attempts: int = Field(default=3, ge=1, le=20)
    # Intervalle de balayage des tâches orphelines dans la boucle du worker.
    queue_reclaim_interval_seconds: float = Field(default=30.0, ge=1.0)
    # Le processus web démarre-t-il un worker en fil d'arrière-plan ? Vrai par
    # défaut (compatibilité mono-conteneur) ; la composition de production le
    # met à false et fait tourner un service `worker` séparé, pour que
    # l'exécution des jobs ne dépende pas du cycle de vie du serveur web.
    web_worker_enabled: bool = True

    # Database connection pool settings
    pool_min: int = Field(default=1, ge=1)
    pool_max: int = Field(default=10, ge=1)
    pool_timeout: float = Field(default=30.0, ge=0.1)
    statement_timeout_ms: int = Field(default=5000, ge=100)
    # Une requête qui traîne est un incident ; une création de schéma qui
    # dure n'en est pas un. Le DDL de migration (index partiels, vues
    # matérialisées, textes pondérés) dépasse couramment 5 s sur un serveur
    # déjà chargé — ce n'est pas une requête emballée, et l'interrompre
    # laisse une installation neuve à moitié migrée. Voir indexer.py.
    migration_timeout_ms: int = Field(default=300000, ge=1000)

    @field_validator("root_paths")
    @classmethod
    def reject_duplicate_roots(cls, value: list[Path]) -> list[Path]:
        if len({str(path).lower() for path in value}) != len(value):
            raise ValueError("root_paths must not contain duplicates")
        return value

    @model_validator(mode="after")
    def validate_network_policy(self) -> "AppConfig":
        local_hosts = {"127.0.0.1", "localhost", "::1"}
        if self.host not in local_hosts and not self.allow_network_access:
            raise ValueError("non-local host requires allow_network_access=true")
        if self.allow_network_access and not self.auth_token:
            raise ValueError("auth_token is required when allow_network_access is enabled")
        if self.host not in local_hosts and self.auth_token and not self.behind_tls_proxy:
            raise ValueError("token authentication over non-local host requires behind_tls_proxy=true")
        return self

    @model_validator(mode="after")
    def validate_connection_urls(self) -> "AppConfig":
        """Refuse un mot de passe NON ENCODÉ dans une URL de connexion.

        ``openssl rand -base64`` peut produire « / » et « + ». Recopié tel quel
        dans ``SEAMTECH_DATABASE_URL`` ou ``SEAMTECH_REDIS_URL``, le « / » casse
        l'URL (et devient le sélecteur de base côté Redis). Le remède est écrit
        dans le message : encoder le mot de passe (``%2F``) ou générer un secret
        SÛR POUR UNE URL (``openssl rand -hex 24``, ou
        ``openssl rand -base64 24 | tr '+/' '-_'``).
        """
        for nom, url in (("SEAMTECH_DATABASE_URL", self.database_url), ("SEAMTECH_REDIS_URL", self.redis_url)):
            if not url:
                continue
            motif = motif_mot_de_passe_non_encode(url)
            if motif:
                raise ValueError(
                    f"{nom} : {motif}. Un secret base64 peut contenir « / » et « + » : encodez-le "
                    "dans l'URL (par exemple « / » → « %2F ») ou générez un secret sûr pour une URL "
                    "(« openssl rand -hex 24 », ou « openssl rand -base64 24 | tr '+/' '-_' »)."
                )
        return self

    @classmethod
    def load(cls, path: str | Path | None = None) -> "AppConfig":
        if path is None:
            config_path = default_config_path()
        else:
            config_path = Path(path).expanduser()
            if not config_path.is_absolute():
                config_path = (Path.cwd() / config_path).resolve()

        if not config_path.exists():
            raise FileNotFoundError(f"Configuration file not found: {config_path}")

        with config_path.open("r", encoding="utf-8") as file:
            data: dict[str, Any] = json.load(file)

        # Environment variable overrides
        if os.environ.get("SEAMTECH_DATABASE_URL"):
            data["database_url"] = os.environ["SEAMTECH_DATABASE_URL"]
        if os.environ.get("SEAMTECH_AUTH_TOKEN"):
            data["auth_token"] = os.environ["SEAMTECH_AUTH_TOKEN"]
        if os.environ.get("SEAMTECH_ROOT_PATHS"):
            raw = os.environ["SEAMTECH_ROOT_PATHS"].strip()
            # Support colon or comma separated
            sep = "," if "," in raw else ":" if ":" in raw else None
            parts = [p.strip() for p in raw.split(sep)] if sep else [raw] if raw else []
            data["root_paths"] = [p for p in parts if p]

        # Render (and other PaaS runtimes) inject PORT rather than knowing
        # about this application's SEAMTECH_PORT setting. When PORT is present,
        # default to a public bind unless the operator explicitly chose a host.
        # Explicit SEAMTECH_HOST/SEAMTECH_PORT always take precedence.
        if os.environ.get("PORT"):
            data["host"] = os.environ.get("SEAMTECH_HOST", "0.0.0.0")
            data["port"] = int(os.environ["PORT"])
        if os.environ.get("SEAMTECH_HOST"):
            data["host"] = os.environ["SEAMTECH_HOST"]
        if os.environ.get("SEAMTECH_ALLOWED_HOSTS"):
            data["allowed_hosts"] = [
                hote.strip()
                for hote in os.environ["SEAMTECH_ALLOWED_HOSTS"].split(",")
                if hote.strip()
            ]
        if os.environ.get("SEAMTECH_PORT"):
            data["port"] = int(os.environ["SEAMTECH_PORT"])
        if os.environ.get("SEAMTECH_ALLOW_NETWORK_ACCESS"):
            data["allow_network_access"] = os.environ["SEAMTECH_ALLOW_NETWORK_ACCESS"].strip().lower() in {
                "1",
                "true",
                "yes",
            }
        if os.environ.get("SEAMTECH_BEHIND_TLS_PROXY"):
            data["behind_tls_proxy"] = os.environ["SEAMTECH_BEHIND_TLS_PROXY"].strip().lower() in {
                "1",
                "true",
                "yes",
            }
        if os.environ.get("SEAMTECH_RATE_LIMIT_PER_MINUTE"):
            data["rate_limit_per_minute"] = int(os.environ["SEAMTECH_RATE_LIMIT_PER_MINUTE"])
        if os.environ.get("SEAMTECH_STORAGE_BACKEND"):
            data["storage_backend"] = os.environ["SEAMTECH_STORAGE_BACKEND"]
        if os.environ.get("SEAMTECH_S3_ENDPOINT_URL"):
            data["s3_endpoint_url"] = os.environ["SEAMTECH_S3_ENDPOINT_URL"]
        if os.environ.get("SEAMTECH_S3_BUCKET"):
            data["s3_bucket"] = os.environ["SEAMTECH_S3_BUCKET"]
        if os.environ.get("SEAMTECH_S3_PUBLIC_ENDPOINT_URL"):
            data["s3_public_endpoint_url"] = os.environ["SEAMTECH_S3_PUBLIC_ENDPOINT_URL"]
        # NOTE : la variable lue est bien SEAMTECH_STORAGE_VERIFY_REREAD. Une
        # version antérieure testait SEAMTECH_REQUIRE_DURABLE_QUEUE puis
        # indexait SEAMTECH_STORAGE_VERIFY_REREAD : dès que la durabilité était
        # exigée sans que la variable de relecture soit posée, AppConfig.load
        # levait KeyError — le conteneur `web` documenté ne démarrait plus.
        if os.environ.get("SEAMTECH_STORAGE_VERIFY_REREAD") is not None:
            data["storage_verify_reread"] = os.environ["SEAMTECH_STORAGE_VERIFY_REREAD"].strip().lower() in {
                "1",
                "true",
                "yes",
                "on",
            }
        if os.environ.get("SEAMTECH_REQUIRE_DURABLE_QUEUE"):
            data["require_durable_queue"] = os.environ["SEAMTECH_REQUIRE_DURABLE_QUEUE"].strip().lower() in {
                "1",
                "true",
                "yes",
            }
        # `is not None` (et non la vérité de la chaîne) : la variable est
        # BOOLÉENNE et « false » est une valeur, pas une absence.
        if os.environ.get("SEAMTECH_REQUIRE_REVISION") is not None:
            data["require_revision"] = os.environ["SEAMTECH_REQUIRE_REVISION"].strip().lower() in {
                "1",
                "true",
                "yes",
                "on",
            }
        if os.environ.get("SEAMTECH_TASK_CLAIM_TTL_SECONDS"):
            data["task_claim_ttl_seconds"] = int(os.environ["SEAMTECH_TASK_CLAIM_TTL_SECONDS"])
        if os.environ.get("SEAMTECH_MAX_TASK_ATTEMPTS"):
            data["max_task_attempts"] = int(os.environ["SEAMTECH_MAX_TASK_ATTEMPTS"])
        if os.environ.get("SEAMTECH_WEB_WORKER_ENABLED"):
            data["web_worker_enabled"] = os.environ["SEAMTECH_WEB_WORKER_ENABLED"].strip().lower() in {
                "1",
                "true",
                "yes",
            }
        if os.environ.get("SEAMTECH_S3_ACCESS_KEY"):
            data["s3_access_key"] = os.environ["SEAMTECH_S3_ACCESS_KEY"]
        if os.environ.get("SEAMTECH_S3_SECRET_KEY"):
            data["s3_secret_key"] = os.environ["SEAMTECH_S3_SECRET_KEY"]
        if os.environ.get("SEAMTECH_S3_REGION"):
            data["s3_region"] = os.environ["SEAMTECH_S3_REGION"]
        if os.environ.get("SEAMTECH_S3_FORCE_PATH_STYLE"):
            data["s3_force_path_style"] = os.environ["SEAMTECH_S3_FORCE_PATH_STYLE"].strip().lower() in {
                "1",
                "true",
                "yes",
            }
        if os.environ.get("SEAMTECH_S3_PREFIX"):
            data["s3_prefix"] = os.environ["SEAMTECH_S3_PREFIX"]
        if os.environ.get("SEAMTECH_REDIS_URL"):
            data["redis_url"] = os.environ["SEAMTECH_REDIS_URL"]
        if os.environ.get("SEAMTECH_SESSION_HOURS"):
            data["session_hours"] = os.environ["SEAMTECH_SESSION_HOURS"]
        if os.environ.get("SEAMTECH_SESSION_IDLE_MINUTES"):
            data["session_idle_minutes"] = os.environ["SEAMTECH_SESSION_IDLE_MINUTES"]
        if os.environ.get("SEAMTECH_ALLOW_SELF_APPROVAL") is not None:
            data["allow_self_approval"] = os.environ["SEAMTECH_ALLOW_SELF_APPROVAL"].strip().lower() in {
                "1",
                "true",
                "yes",
                "on",
            }
        if os.environ.get("SEAMTECH_REQUIRE_REDIS_SESSIONS"):
            data["require_redis_sessions"] = os.environ["SEAMTECH_REQUIRE_REDIS_SESSIONS"].strip().lower() in {
                "1",
                "true",
                "yes",
                "on",
            }
        if os.environ.get("SEAMTECH_ENABLE_OCR") is not None:
            data["enable_ocr"] = os.environ["SEAMTECH_ENABLE_OCR"].strip().lower() in {
                "1",
                "true",
                "yes",
                "on",
            }
        if os.environ.get("SEAMTECH_TESSERACT_COMMAND"):
            data["tesseract_command"] = os.environ["SEAMTECH_TESSERACT_COMMAND"]
        if os.environ.get("SEAMTECH_OCRMYPDF_COMMAND"):
            data["ocrmypdf_command"] = os.environ["SEAMTECH_OCRMYPDF_COMMAND"]
        if os.environ.get("SEAMTECH_DELETE_LOCAL_AFTER_UPLOAD"):
            data["delete_local_after_upload"] = os.environ["SEAMTECH_DELETE_LOCAL_AFTER_UPLOAD"].strip().lower() in {
                "1",
                "true",
                "yes",
            }
        if os.environ.get("SEAMTECH_REPORTS_RETENTION_DAYS"):
            data["reports_retention_days"] = int(os.environ["SEAMTECH_REPORTS_RETENTION_DAYS"])
        if os.environ.get("SEAMTECH_STAGED_RETENTION_DAYS"):
            data["staged_retention_days"] = int(os.environ["SEAMTECH_STAGED_RETENTION_DAYS"])
        if os.environ.get("SEAMTECH_AUDIT_RETENTION_DAYS"):
            data["audit_retention_days"] = int(os.environ["SEAMTECH_AUDIT_RETENTION_DAYS"])
        if os.environ.get("SEAMTECH_MIN_FREE_BYTES"):
            data["min_free_bytes"] = int(os.environ["SEAMTECH_MIN_FREE_BYTES"])
        if os.environ.get("SEAMTECH_POOL_MIN"):
            data["pool_min"] = int(os.environ["SEAMTECH_POOL_MIN"])
        if os.environ.get("SEAMTECH_POOL_MAX"):
            data["pool_max"] = int(os.environ["SEAMTECH_POOL_MAX"])
        if os.environ.get("SEAMTECH_POOL_TIMEOUT"):
            data["pool_timeout"] = float(os.environ["SEAMTECH_POOL_TIMEOUT"])
        if os.environ.get("SEAMTECH_STATEMENT_TIMEOUT_MS"):
            data["statement_timeout_ms"] = int(os.environ["SEAMTECH_STATEMENT_TIMEOUT_MS"])
        if os.environ.get("SEAMTECH_MIGRATION_TIMEOUT_MS"):
            data["migration_timeout_ms"] = int(os.environ["SEAMTECH_MIGRATION_TIMEOUT_MS"])

        config = cls.model_validate(data)

        base_path = config_path.parent.parent if config_path.parent.name == "config" else config_path.parent
        config.root_paths = [
            root_path if root_path.is_absolute() else base_path / root_path for root_path in config.root_paths
        ]
        if not config.database_path.is_absolute():
            config.database_path = base_path / config.database_path
        config.excluded_extensions = {
            extension.lower() if extension.startswith(".") else f".{extension.lower()}"
            for extension in config.excluded_extensions
        }
        config.external_extractors = {
            extension.lower() if extension.startswith(".") else f".{extension.lower()}": command
            for extension, command in config.external_extractors.items()
        }
        return config


# ---------------------------------------------------------------------------
# Lot PROD — refus des secrets d'exemple aux points d'entrée déployés.
#
# `.env.example` publie des valeurs d'exemple ; compose n'exige que du
# non-vide (`${VAR:?}`). Sans ce garde-fou, copier l'exemple démarre un
# service « protégé » par des secrets publics. La validation vit aux points
# d'entrée de production (`serve`, worker, sauvegarde planifiée), jamais
# dans `create_app`/`AppConfig` : les tests y construisent des configs à
# jetons courts en toute légitimité. Les messages nomment les CHAMPS,
# jamais les valeurs — un journal ne doit pas devenir le canal de fuite.
# ---------------------------------------------------------------------------

SECRETS_EXEMPLES: frozenset[str] = frozenset(
    {
        "change-me",
        "changeme",
        "change_me",
        "changez-moi",
        "exemple",
        "example",
        "motdepasse",
        "mot-de-passe",
        "password",
        "votre-secret",
        "votre-mot-de-passe",
    }
)

_HOTES_LOOPBACK: frozenset[str] = frozenset({"127.0.0.1", "localhost", "::1"})

_LONGUEUR_MINIMALE_SECRET = 8


def _secret_inacceptable(valeur: str) -> bool:
    nettoyee = valeur.strip()
    return nettoyee.lower() in SECRETS_EXEMPLES or len(nettoyee) < _LONGUEUR_MINIMALE_SECRET


def _mot_de_passe_url(url: str | None) -> str | None:
    if not url:
        return None
    try:
        mot_de_passe = urlparse(url).password
    except ValueError:
        return None
    return unquote(mot_de_passe) if mot_de_passe else None


def exiger_secrets_production(config: AppConfig) -> None:
    """Lève ``ValueError`` si un secret de la config est d'exemple ou trop court.

    Appelée par les points d'entrée déployés juste après ``AppConfig.load`` :
    un conteneur qui refuse de démarrer se diagnostique (`docker compose
    logs`), un service ouvert avec des secrets publics ne se voit pas.
    """
    problemes: list[str] = []
    mode_production = os.environ.get("SEAMTECH_PRODUCTION", "").strip().lower() in {"1", "true", "yes"}
    if mode_production and not config.allowed_hosts:
        problemes.append("SEAMTECH_ALLOWED_HOSTS absent ou vide en mode production")
    if config.auth_token is None:
        if config.host not in _HOTES_LOOPBACK:
            problemes.append("auth_token absent alors que host n'est pas en loopback")
    elif _secret_inacceptable(config.auth_token):
        problemes.append("auth_token (valeur d'exemple ou trop courte)")
    if config.s3_secret_key and _secret_inacceptable(config.s3_secret_key):
        problemes.append("s3_secret_key (valeur d'exemple ou trop courte)")
    mot_de_passe_base = _mot_de_passe_url(config.database_url)
    if mot_de_passe_base and _secret_inacceptable(mot_de_passe_base):
        problemes.append("mot de passe de database_url (valeur d'exemple ou trop courte)")
    mot_de_passe_redis = _mot_de_passe_url(config.redis_url)
    if mot_de_passe_redis and _secret_inacceptable(mot_de_passe_redis):
        problemes.append("mot de passe de redis_url (valeur d'exemple ou trop courte)")
    if problemes:
        raise ValueError(
            "Secrets de production inacceptables : "
            + " ; ".join(problemes)
            + ". Générez des secrets dédiés (par exemple `openssl rand -base64 32`),"
            " voir .env.example. Démarrage refusé."
        )
