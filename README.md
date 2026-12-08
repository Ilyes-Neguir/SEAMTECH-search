# SEAMTECH Search

![version](https://img.shields.io/badge/version-1.0.0-blue) ![licence](https://img.shields.io/badge/licence-propri%C3%A9taire-lightgrey)

Plateforme interne de recherche de fichiers, d'ingestion de dossiers techniques et de rapports de synthèse pour la voilerie SEAMTECH.

Elle indexe les dossiers de fabrication, extrait les fiches techniques (par gabarit, avec traçabilité de chaque valeur), les fait valider, et les rend recherchables et comparables.

**Version :** 1.0.0 (`seamtech_search/__version__`, `pyproject.toml`, `frontend/package.json`, tag `v1.0.0`).

**Pile :** FastAPI · PostgreSQL 16 + pgvector · Redis 7 · stockage S3 (MinIO / R2 / AWS) · Next.js 16 · React 19.

## Écrans

Frontend Next.js, connexion obligatoire (`/login`) : recherche, fiches, dossiers, import (`/nouveau`), validation, comparaison, extractions, gabarits, comptes, confiance, qualité, notifications.

## État et vérification

- Dernier rapport d'état de production publié : [`docs/RAPPORT_ETAT_PRODUCTION_2026-11-18.md`](docs/RAPPORT_ETAT_PRODUCTION_2026-11-18.md) (daté, à relire avant de s'y fier).
- Refonte visuelle du 08/12/2026 : [`docs/REFONTE_RAPPORT_2026-12-08.md`](docs/REFONTE_RAPPORT_2026-12-08.md) ; recette : [`docs/RECETTE_EXHAUSTIVE_2026-12-08.md`](docs/RECETTE_EXHAUSTIVE_2026-12-08.md).
- Preuves reproductibles : [`docs/VERIFICATION.md`](docs/VERIFICATION.md) et `docs/verite_terrain/TRACABILITE_LIVRAISON.md`.
- Historique des changements : [`CHANGELOG.md`](CHANGELOG.md).

---

## Architecture

```
Browser → Next.js Frontend (proxy) → FastAPI API → PostgreSQL 16 + pgvector (FTS + métier) + Redis 7 (single) + S3 (MinIO/R2/AWS)
                                      │
                                      ├─ web : accepte les imports, N'EXÉCUTE RIEN (SEAMTECH_WEB_WORKER_ENABLED=false)
                                      │        └─ Retention scheduler (daily, preserves quarantine)
                                      └─ worker (service séparé) : exécute les imports depuis la file Redis
                                               └─ Object Storage is source of truth, local reports are cache
```

- **Object Storage (MinIO / R2 / AWS S3):** Durable store. Keys are collision-free: `{s3_prefix}/{import_id}/{sha256(relative_path)}/{filename}`. Existing keys are never overwritten — next free `-2`, `-3` suffix is used. Bucket versioning is requested at creation (best-effort: Cloudflare R2 does not implement `PutBucketVersioning`, so `versioning_available: false` is reported in `/health` and suffix protection is used). Every upload is verified by reading back **size + SHA-256** (stored as object metadata `seamtech-sha256`/`seamtech-taille`) before local purge is allowed — never by comparing an ETag to an MD5 (a multipart ETag, or R2, is not an MD5). The original relative path travels with the object as URL-encoded `seamtech-chemin`, so an object can be traced back to its folder from the bucket alone.
- **Database (PostgreSQL 16 via `pgvector/pgvector:pg16` — Lot A requires the `vector` extension; SQLite fallback for the legacy file index only, the fiche layer is PostgreSQL-only per plan §17.1):** Stores document index, `tsvector` GIN search, `JSONB` import payloads, `object_key`/`object_bucket`/`uploaded_at`/`upload_status` per document, `import_jobs` with `updated_at` heartbeat, `schema_migrations` versioned migrations, the legacy `audit_log` compatibility table (SQLite + login lockout), and — since migration `025_audit_logs` — the canonical PostgreSQL `audit_logs` journal: append-only trigger, SHA-256 hash chain, structured actor/resource, no automatic pruning. Migration `026_boat_models_aliases` (Lot 2) adds the canonical boat-model referential (`boat_models`, aliases, reversible merge history, `search_synonyms`, `bateau.boat_model_id`) without rewriting historical boat labels.
- **Redis 7 (single container, not cluster):** `RPUSH`/`BLMOVE` queue → processing list, `seamtech:retry:<queue>` sorted set with exponential backoff `2**attempt`, `seamtech:deadletter:<queue>` list after 3 attempts, `seamtech:job:{id}` cache 24h TTL, `seamtech:cancel:{id}` flag for distributed cancellation, sliding-window rate limiter 600 req/min via sorted sets. `/health` reports `upload_dead_letters`.
- **API (FastAPI):** Stateless except for scratch. Scratch `data/uploads/<uuid>_<folder>` is purged **only** when `upload_status == uploaded` and every artifact verified (`all_verified`). On failure, import is marked `upload_incomplete`, moved to `data/quarantine/` (never pruned), and surfaced in UI. `/health` is read-only, cheap, does not call `initialize()`. Docs (`/docs`, `/openapi.json`) disabled when `auth_token` set, and not exempt from rate limiting. Auth uses `secrets.compare_digest` constant-time.
- **Worker (separate service, `docker compose` → `worker`):** `python -m seamtech_search.worker_service` runs `worker_loop` in its own process, so a web restart/upgrade no longer kills a running import. `process_import_task` handles upload verification, quarantine, and purge gating; the loop drains the retry set first, acks on success, retries with exponential backoff, and deadletters after `SEAMTECH_MAX_TASK_ATTEMPTS` (3) with a reason recorded in `import_jobs.failure_reason`. Claims (`seamtech:claim:<queue>:<job_id>`, TTL 300 s) make a killed worker's task recoverable; workers register under `seamtech:worker:*` for supervision. Cancellation crosses processes via a Redis flag; an in-memory fallback remains for the no-Redis development path. `--verifier` prints a JSON diagnostic and exits 2 when Redis is unreachable, so a supervisor sees a useless worker instead of a green one. Full contract: `docs/FILE_DURABLE.md`.
- **Frontend (Next.js 16):** No Vercel Analytics, no `v0.app` metadata. Package name `seamtech-search-frontend`. Sample data fallback only when `SEAMTECH_DEMO_MODE=1` and never in production (`NODE_ENV === production` → 503). Download buttons link to `GET /imports/{id}/artifacts/{artifact}` which serves the bytes **through the authenticated API** (so it works from any workshop PC) and only redirects to a presigned URL (900s expiry) when the operator declares a browser-reachable `SEAMTECH_S3_PUBLIC_ENDPOINT_URL`. Since Lot 4a, fiche search results also render a bounded, query-relevant document excerpt from structured text segments (real extracted document first, then document chunk, then explicitly-labelled fiche fields), with matches shown as semantic `<mark>` text rather than interpreted HTML.

**Limits / non-goals:**
- Auth is nominative (table `utilisateur` + `session_ui` in PostgreSQL), with two roles: `operateur` and `administrateur`. Account management endpoints (`/auth/utilisateurs…`) require `administrateur`; everything else is available to any signed-in operator. There is no per-project ACL and no enterprise RBAC. The `SEAMTECH_UI_PASSWORD` « secours » account is a shared rescue path, has no revocable session row, and should be left empty once nominative accounts exist.
- Imports are executed by the separate `worker` service, not by `web`. Redis delivery is at-least-once: idempotence (not "exactly once") is what prevents duplicate projects/documents. See `docs/FILE_DURABLE.md`.
- No `Redis Cluster`, single Redis.
- Audit log not immutable.
- Search uses `simple` tsvector (no French stemming) with OR prefix matching (`term:* | term:*`) and rank boost for all-terms (`&`). Identical semantics on SQLite (FTS5 `OR` + `*`) and Postgres.
- `scan_snapshot` does full table copy (`CREATE TABLE AS`) for rollback — O(N) cost, okay for <100k docs, at scale should use transaction savepoint.
- Retention runs daily via asyncio scheduler (60s after startup, then 86400s) plus manual `POST /maintenance/cleanup`. Cadence documented here.

---

## Quickstart

```bash
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD, REDIS_PASSWORD,
#            SEAMTECH_AUTH_TOKEN, SEAMTECH_UI_PASSWORD, SEAMTECH_SESSION_SECRET
docker compose up -d
```

> **Note registre MinIO (2026-09-24)** : plus aucun registre ne publie
> l'image MinIO (quay.io supprimé, docker.io retiré le 2026-09-11,
> dl.min.io « 410 Gone — projects archived »). Avant `docker compose up`,
> construire l'image locale depuis les sources officielles archivées :
> `bash scripts/construire_image_minio.sh` (la CI fait de même).

Services (all `restart: unless-stopped`, bound to `127.0.0.1`):

| Service | URL | Notes |
|---|---|---|
| Frontend | http://localhost:3000 | Proxies to backend; sign-in required at `/login` |
| Backend | http://localhost:8000 | `/live`, `/ready`, `/health`, `/metrics` |
| MinIO S3 | http://localhost:9000 | API |
| MinIO Console | http://localhost:9001 | UI |
| Postgres | localhost:5433 | `seamtech`/`seamtech_search` |
| Redis | localhost:6379 | Requires `REDIS_PASSWORD` |

---

## Configuration

Env overrides (all `SEAMTECH_` prefixed) or `config/config.json` (must exist, no silent fallback to example):

| Var | Purpose | Default |
|---|---|---|
| `SEAMTECH_ROOT_PATHS` | Colon or comma separated search roots | required via file or env |
| `SEAMTECH_DATABASE_URL` | Postgres URL | — |
| `SEAMTECH_AUTH_TOKEN` | Shared **server-to-server** token (32+ chars), never sent to the browser | — (mandatory in compose) |
| `SEAMTECH_UI_PASSWORD` | Password the operator types at `/login` | — (mandatory in compose; unset ⇒ login fails closed with 503) |
| `SEAMTECH_SESSION_SECRET` | HMAC key signing the httpOnly session cookie | — (mandatory in compose) |
| `SEAMTECH_SESSION_HOURS` | Session lifetime | `12` |
| `SEAMTECH_SECURE_COOKIES` | Force the `Secure` cookie flag | auto from TLS proxy / `X-Forwarded-Proto` |
| `SEAMTECH_BEHIND_TLS_PROXY` | Allow non-localhost binding with token auth when a TLS terminator is in front | config default `false`; compose: web `true`, frontend `false` (different purposes — see `docs/TLS.md`) |
| `SEAMTECH_S3_ENDPOINT_URL`, `SEAMTECH_S3_BUCKET`, `SEAMTECH_S3_ACCESS_KEY`, `SEAMTECH_S3_SECRET_KEY` | S3 | — |
| `SEAMTECH_REDIS_URL` | `redis://:password@host:6379/0` | — |
| `SEAMTECH_MIN_FREE_BYTES` | Disk floor | 1GB |
| `SEAMTECH_RATE_LIMIT_PER_MINUTE` | — | 600 |

`config.example.json` now uses Linux path `/data/SEAMTECH/DesignFiles`, no hardcoded `minioadmin`.

---

## API

Référence complète des endpoints : [`docs/API.md`](docs/API.md). Sondes : `/live`, `/ready`, `/health`, `/metrics`.

---

## Tests

```bash
ruff check .
# Sélection par MARQUEUR, jamais par sous-chaîne de nom : un test qui exige un service le déclare
# (`postgres`, `s3`, `sauvegarde`, `perf`).
pytest -q -m "not postgres and not s3 and not perf and not recette_corpus and not integration_docker and not redis_queue"
# Avec couverture (même sélection que le garde-fou CI) :
pytest -m "not s3 and not perf" -q --cov=seamtech_search --cov-report=term --cov-report=json:coverage.json
python scripts/coverage_gate.py coverage.json   # code retour 1 si un seuil est franchi
# Intégration réelle (docker compose up requis) :
SEAMTECH_TEST_S3_URL=http://localhost:9000 pytest -m s3 -q
# File Redis réelle (Redis + PostgreSQL réels) :
SEAMTECH_TEST_REDIS_URL=redis://:pass@127.0.0.1:6379/1 \
SEAMTECH_TEST_DATABASE_URL=postgresql://seamtech@127.0.0.1:5432/seamtech_search \
  pytest -q -m "redis_queue"
```

Frontend : `cd frontend && pnpm install && pnpm build` ; tests unitaires `pnpm test:unite` ; E2E `pnpm test:e2e`. Seuils de couverture : `scripts/coverage_gate.py`.

---

## Documentation

| Document | Contenu |
|---|---|
| [`docs/API.md`](docs/API.md) | Référence de l'API |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Déploiement en production (Compose) |
| [`docs/DEPLOYMENT_CLOUDFLARE.md`](docs/DEPLOYMENT_CLOUDFLARE.md) | Production derrière Cloudflare (Tunnel) |
| [`docs/DEPLOYMENT_RENDER.md`](docs/DEPLOYMENT_RENDER.md) | Déploiement sur Render |
| [`docs/TLS.md`](docs/TLS.md) | Proxy TLS et durcissement réseau |
| [`docs/VERIFICATION.md`](docs/VERIFICATION.md) | Preuves reproductibles |
| [`docs/STRUCTURE.md`](docs/STRUCTURE.md) | Organisation du dépôt |
| [`docs/FILE_DURABLE.md`](docs/FILE_DURABLE.md) | File d'import durable (Redis) |
| [`docs/OUTILS_PHASE0.md`](docs/OUTILS_PHASE0.md) | Inventaire d'archive et banc d'extraction |
| [`docs/adr/`](docs/adr/) | Décisions d'architecture |
| [`SECURITY.md`](SECURITY.md) | Politique de sécurité |
| [`GUIDE_DEMARRAGE_LOCAL.md`](GUIDE_DEMARRAGE_LOCAL.md) | Démarrage local |

---

## Sécurité

- Token compare uses `secrets.compare_digest`.
- `/docs`/`/openapi.json` disabled when auth token set, not in rate-limiter exempt.
- Lot 0b: PostgreSQL object bytes (`/pieces/{id}/…`, import artifacts) require a live human session; operational surfaces (`/audit`, `/metrics`, `/preview`, `/maintenance/*`, `/ml/*`, search journal) require an administrator session. Next.js data proxies forward the signed-cookie session identity to the backend.
- Lot 2: boat-referential mutations (`POST /referentiel/bateaux/{id}/alias|fusion|defusion`) also require a verified administrator session; merges are explicit, historized and reversible, never inferred from spelling alone.
- Frontend sample fallback gated on `SEAMTECH_DEMO_MODE=1`, impossible in production → 503.
- Backend container runs as non-root `seamtech`, has `HEALTHCHECK`, does not include `pytest`/`httpx` (split to `requirements-dev.txt`), copies `config/` and seeds `config/config.json` from `config.example.json` at build time (see `Dockerfile`).
- MinIO and Redis credentials mandatory (`:?` in compose), Redis `requirepass` set, `BEHIND_TLS_PROXY` is `false` in app config and `true` for the web service in compose (the office deployment sits behind a TLS terminator and web must bind `0.0.0.0` so the frontend container can reach it — the backend refuses non-loopback bind + token + `false`), `restart: unless-stopped` everywhere.
- `default_config_path()` fails loudly if `config.json` missing.
- OneDrive code deleted (module, config, tests, `pending_reauth` UI).
- **The UI requires sign-in.** Every route under `frontend/app/api/*` returns `401` without a valid
  httpOnly session cookie, and `app/page.tsx` redirects to `/login`. Previously the frontend
  forwarded `SEAMTECH_AUTH_TOKEN` for anyone who could reach it, with no login at all. See
  [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#authentication) for the decision and the two deliberate
  exceptions (`/api/auth/*`, and `/api/health`'s count-free liveness payload).

---

## Licence

Propriétaire interne — SEAMTECH. Tous droits réservés.
