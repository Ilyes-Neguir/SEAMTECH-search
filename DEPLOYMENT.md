# Production deployment runbook

This runbook describes the production Compose stack without selecting a hosting
provider. It assumes a Linux Docker host or Docker Desktop with Linux containers.
The production Compose file publishes only the frontend entrypoint; PostgreSQL,
Redis, API, worker, and scheduler remain on the private Compose network. Put a
TLS-terminating reverse proxy in front of the frontend for remote access.

> **Security boundary:** this runbook is operational guidance, not a security
> certification. Audit approval and a green CI run do not certify the deployment.
> Never place real client files in CI. Client files already present in Git history
> remain a separate Phase 7 confidentiality blocker.

## 1. Prerequisites

- Docker Engine with Compose v2, or Docker Desktop using Linux containers.
- Enough disk for the database, working files, logs, and restore staging; production
  container limits total about 12 GB RAM. Monitor host disk independently.
- A hostname and TLS termination if users connect over a network.
- Two independently provisioned S3-compatible object-store targets: one for
  application documents and another for backups. Each has a dedicated restricted
  identity. Do not point the backup target at the application MinIO volume.
- An independently escrowed GPG encryption passphrase; instructions below.
- A synthetic or operator-owned corpus directory outside Git.

The registry digest updater is `.github/workflows/pin-image-digests.yml`; it resolves
manifest-list digests with Docker Buildx and refuses an index that lacks either
`linux/amd64` or `linux/arm64`. Production Compose builds local PostgreSQL
and Redis runtime wrappers from these pinned bases (`deploy/postgres.Dockerfile`
and `deploy/redis.Dockerfile`), applies current OS security updates, and compiles
the PostgreSQL privilege-drop helper with the pinned Go toolchain. Keep the
`SEAMTECH_POSTGRES_IMAGE` and `SEAMTECH_REDIS_IMAGE` overrides unset unless you
have independently built and scanned equivalent images; the standard startup
command below rebuilds them. CI builds and smoke-tests both target architectures.

## 2. Configure secrets and storage

From the repository root:

```bash
cp deploy/.env.production.example deploy/.env.production
chmod 600 deploy/.env.production
${EDITOR:-vi} deploy/.env.production
mkdir -p data/backups logs
```

On Windows PowerShell, use `Copy-Item deploy/.env.production.example
deploy/.env.production`; protect the file with the account/volume permissions
appropriate for that machine. Fill every required value in the template. Use
separate random secrets, and keep `SEAMTECH_UI_PASSWORD` empty unless a temporary
shared rescue login is deliberately needed. An empty value disables that rescue
login; named accounts continue to work.

Set `SEAMTECH_ALLOWED_HOSTS` to the public DNS name(s) users will send in the
HTTP `Host` header **and** the internal Compose DNS name `web`. The frontend
calls the API at `http://web:8000`, so the backend's `TrustedHostMiddleware`
checks `web` on those server-to-server requests. The value must be non-empty in
production; for example: `app.example.com,web`. Set
`SEAMTECH_WEB_BIND=127.0.0.1` when a reverse proxy on the Docker host connects via
loopback; for a proxy in another network namespace, use a firewall-restricted
interface and ensure only that proxy can reach port 3000. Never publish the
backend, database, or Redis ports.

Provision the application and backup buckets, versioning, and restricted
identities at their independent endpoints before the first start. The application
identity must not have access to the backup bucket. The backup identity must not
have access to the documents bucket or account administration. Keep
`SEAMTECH_ALLOW_LOCAL_BACKUP=false` in normal production; the explicit local
backup override is a temporary, logged exception, not a substitute for off-site
storage.

Generate random secrets on a trusted machine (for example, `openssl rand -hex 32`).
For the GPG passphrase use a unique, high-entropy value of at least 32 characters;
never reuse a login or database password.

## 3. First start and health checks

Review the fully interpolated production configuration before starting it. On a
Linux host, prepare the initial bind-mount directories for the non-root backend
user before the first `up`; Docker can create missing host paths as `root:root`,
which prevents the backup scheduler from writing and leaves its healthcheck red.
Keep these paths on a Linux filesystem when using Docker Desktop with WSL 2.

```bash
compose=(docker compose --env-file deploy/.env.production -f docker-compose.prod.yml)
"${compose[@]}" config --quiet
"${compose[@]}" build web
app_uid=$("${compose[@]}" run --rm --no-deps --entrypoint id web -u)
app_gid=$("${compose[@]}" run --rm --no-deps --entrypoint id web -g)
# Initial setup only: data/ and logs/ must be new/empty. Do not recursively
# change ownership of an existing installation without reviewing its contents.
sudo chown -R "$app_uid:$app_gid" data logs
"${compose[@]}" run --rm --no-deps --entrypoint python web -c \
  "from pathlib import Path; paths=(Path('/app/data'), Path('/app/data/backups'), Path('/app/logs')); [p.mkdir(parents=True, exist_ok=True) for p in paths]; [((p/'.write-probe').write_text('ok'), (p/'.write-probe').unlink()) for p in paths]"
"${compose[@]}" up -d --build
"${compose[@]}" ps
```

If the write probe fails, stop here and correct the host permissions before
starting the services. For an existing installation, preserve its current data
and inspect ownership before applying any permission change.

Wait for `postgres`, `redis`, `web`, `worker`, `sauvegarde`, and `frontend` to be
healthy. `provisionner-extensions` is a one-shot job and should exit successfully.
Redis uses AOF with `appendfsync everysec` and the named `redis-data` volume mounted
at `/data`; this preserves the durable queue across container recreation, but is
not a backup against host or disk loss. Never use `docker compose down -v` in a
routine deployment or rollback.

For an existing installation created from an older production Compose file that
had no Redis data volume, do not recreate Redis until accepted and processing
jobs have been drained or the old Redis `/data` has been preserved and migrated.
If queue state cannot be verified, pause the rollout and reconcile jobs with the
PostgreSQL `import_jobs` record before proceeding. A new deployment creates an
empty named volume and does not require this migration.

Check logs for a service that is not healthy:

```bash
docker compose --env-file deploy/.env.production -f docker-compose.prod.yml logs --tail 100
```

Verify the public frontend health route through the TLS endpoint, or locally at
`http://127.0.0.1:3000/api/health` when bound to loopback. Confirm an authenticated
operator can search and that the API/database are not directly reachable from an
untrusted network.

For the local Docker Desktop development stack (which uses local MinIO, not the
production off-site configuration), run `deploy/verify-local.sh`. Exact commands:

- **Git Bash**, from the repository root: `bash deploy/verify-local.sh`
- **PowerShell**, from the repository root with Git for Windows installed:
  `& 'C:\Program Files\Git\bin\bash.exe' .\deploy\verify-local.sh`

That script builds the locally sourced MinIO image, provisions its local test
identities, starts the default Compose stack, waits for healthchecks, probes the
frontend, and leaves containers/volumes running. It does not delete data.

## 4. Create the first named administrator

Production signup is disabled by default. Create the first named `admin` after
the database and API container are healthy. The CLI prompts for the password on
standard input; do not put it in command arguments or shell history:

```bash
docker compose --env-file deploy/.env.production -f docker-compose.prod.yml \
  exec web python -m seamtech_search.comptes.cli creer \
  --identifiant admin-initial --nom 'Initial administrator' --role admin
```

When running non-interactively, pipe a securely read password through standard
input. Immediately sign in, change the initial password if required, create
separate nominative accounts with least privilege, and confirm the admin account
is not used as a shared daily login. Roles are `admin`, `lecture`, `utilisateur`,
and `approbateur`; the application does not define a combined `staff` role.

## 5. Import archives

Place only authorized archives under the host directory configured by
`SEAMTECH_CORPUS_HOST_PATH`. Keep that directory outside Git and outside CI. The
production container mounts it read-only at `/app/donnees/etape0`; the application
also has its configured working/data paths. Sign in with a nominative account,
open the import workflow, select a small representative archive first, and wait
for the durable worker queue to report completion. Check the resulting records,
attachments, extraction status, and audit log before importing the rest. Never
interpret queue acceptance as proof that a batch completed.

## 6. Backups, encryption, and recovery

The scheduler writes coordinated database/files manifests, encrypts each object
client-side with GPG OpenPGP before transfer, and uploads to the independent
backup endpoint. Automatic retention remains disabled until coordinated restore
evidence passes. The intended policy is bounded: seven daily and four weekly
backups after the restore gate is proven. Check `/health`, scheduler logs, remote
object inventory, and the restore evidence rather than setting a manual proof flag.

### Key custody — unrecoverable if lost

**If `SEAMTECH_BACKUP_ENCRYPTION_KEY` is lost, the encrypted backups cannot be
recovered.** This implementation uses GPG symmetric encryption: the environment
value is the decryption passphrase (not an asymmetric GPG keypair). Store it in a
password manager outside the server and maintain a separate offline recovery
copy under controlled access. Do not store it in the backup bucket, beside the
backup disk, in Git, or only on the machine being backed up. Restrict access and
record who can retrieve it during an incident.

### Prove recovery from a fresh machine

At least once before production launch, and periodically thereafter:

1. Provision a clean machine with Docker/Python/GPG and an empty restore target.
2. Retrieve the encryption passphrase from the independent password manager; do
   not copy the original server's `.env` or database directory.
3. Pull the encrypted backup objects from the backup endpoint to the clean
   machine. Keep the originals unchanged.
4. Supply the passphrase through the documented environment/secret input, then
   run `python -m seamtech_search.sauvegarde restaurer --coordonnee` against
   the isolated database and files target. The command downloads/decrypts to a
   private temporary directory and validates manifest hashes before restoring.
5. Check table/object counts, schema version, sampled file hashes, manifest
   inventory, and a functional search. Record restore duration and evidence.
6. Remove temporary plaintext only after the checks pass, using an approved
   secure-erasure policy for the host/storage medium.

CI exercises the restore path only with generated synthetic data and a CI-only
key. It is not proof that a production operator has the correct key or credentials.

For an additional copy on a separately mounted disk, configure a provider-neutral
rclone remote out of band and pull encrypted objects only:

```bash
SEAMTECH_RCLONE_SOURCE='<remote:path-to-backups>' \
  scripts/puller_sauvegardes_hors_site.sh /mnt/external-backup
```

The puller does not copy the decryption key and does not delete remote data.

## 7. Update

Before updating, verify the latest CI result for the exact commit, confirm the
backup scheduler has produced a recent manifest, and retain a known-good image
set. Then update the branch/release checkout and apply:

```bash
git pull --ff-only
docker compose --env-file deploy/.env.production -f docker-compose.prod.yml \
  up -d --build --remove-orphans
docker compose --env-file deploy/.env.production -f docker-compose.prod.yml ps
```

Review logs and healthchecks, then run a small search/import check. Schema
migrations are applied by the application startup path; do not independently
delete database files or volumes.

## 8. Rollback

If the new version fails its health or smoke checks, stop deployment changes and
revert the source/image selection to the last known-good release. Bring the stack
back with that exact image set, then re-check health. Do not restore an older
backup merely to roll back code: schema migrations can be additive and the
backup may contain newer valid business data. If data restoration is necessary,
use the coordinated restore procedure into an isolated target first, verify it,
and obtain an explicit operator decision before replacing production data.

Keep the audit/security journal and backup manifests. Never run `docker compose
down -v` as a rollback shortcut; it deletes named volumes.
