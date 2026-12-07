# SEAMTECH Search office deployment

This is the supported deployment path for an office machine running Docker Desktop
(Windows) — or a workshop server/VM. The stack is SIX compose services: `postgres`,
`redis`, `minio`, `web` (API), `worker` (separate process: imports survive a
restart) and `frontend` (Next.js); `docker compose ps` must show all six as
`running (healthy)`. For object storage, **MinIO is the supported provider for this
release** (the compose file ships it and CI proves the six-service stack);
S3-compatible endpoints such as Cloudflare R2 remain optional — do not reopen the
architecture while an archive is being imported. Whether this machine is a local
workshop server or a remote VPS is a design decision with consequences (a remote
host makes workshop access depend on the internet link): see
`docs/verite_terrain/DECISION_MATERIEL.md`. The compose file publishes the
application ports on `127.0.0.1`; expose the frontend to the office LAN only
through a TLS-terminating reverse proxy.

## Prerequisites

- Windows 10/11 with Docker Desktop using the WSL 2 backend.
- Docker Desktop has enough CPU, memory, and disk for the document collection.
- The repository is checked out on a local drive shared with Docker Desktop.
- A hostname and certificate are available if other office computers will use the
  application. Do not publish the backend or database ports directly to the LAN.

Verify the installation in PowerShell:

```powershell
docker version
docker compose version
```

## First installation

Run these commands from the repository directory. Keep the repository directory
stable: the named database and MinIO volumes survive container recreation, while
`data` contains the local working files and cache.

```powershell
New-Item -ItemType Directory -Force data, logs, data\DesignFiles | Out-Null
Copy-Item .env.example .env
notepad .env
```

Edit `.env` before starting the stack. Set unique, long values for all required
secrets; add `REDIS_PASSWORD`, which is required by `docker-compose.yml`, and the
two UI sign-in values described under [Authentication](#authentication).

Two of these values are embedded in **connection URLs**: `docker-compose.yml`
builds `SEAMTECH_DATABASE_URL` from `POSTGRES_PASSWORD` and `SEAMTECH_REDIS_URL`
from `REDIS_PASSWORD`. Generate them **URL-safe** (`openssl rand -hex 24`, or
`openssl rand -base64 24 | tr '+/' '-_'`). A raw base64 secret can contain `/`,
which breaks the URL — in a Redis URL the `/` silently becomes the database
selector. The application refuses to start with an explicit message when a
password in either URL is not encoded (`AppConfig.validate_connection_urls`).

**Example secrets are refused (Lot PROD).** Copying `.env.example` without
editing it does not start a weakly-protected stack: the deployed entry points
(`serve`, `worker`, `sauvegarde`) reject known example values (`change-me`, …)
and secrets shorter than 8 characters with an explicit, value-free error
(`exiger_secrets_production`), and the frontend treats an example
`SEAMTECH_UI_PASSWORD` / `SEAMTECH_SESSION_SECRET` as *not configured* — the
login page then shows its fail-closed screen. If a container keeps restarting
right after an install, `docker compose logs web` names the offending field.

```dotenv
POSTGRES_PASSWORD=<long-random-postgres-password>
MINIO_ROOT_USER=<long-random-minio-admin-user>
MINIO_ROOT_PASSWORD=<long-random-minio-admin-password>
REDIS_PASSWORD=<long-random-redis-password>
SEAMTECH_AUTH_TOKEN=<long-random-shared-token>
SEAMTECH_UI_PASSWORD=<the password the operator types at /login>
SEAMTECH_SESSION_SECRET=<long-random-cookie-signing-key>
SEAMTECH_S3_BUCKET=seamtech-documents
SEAMTECH_ROOT_PATHS=/app/data/DesignFiles
# Dedicated APPLICATION identity: restricted to SEAMTECH_S3_BUCKET only.
SEAMTECH_S3_ACCESS_KEY=seamtech-app
SEAMTECH_S3_SECRET_KEY=<long-random-app-secret>
# Dedicated off-site backup destination and restricted identity.
SEAMTECH_BACKUP_ENDPOINT_URL=<independent-object-storage-endpoint>
SEAMTECH_BACKUP_REGION=<backup-region>
SEAMTECH_BACKUP_ACCESS_KEY=seamtech-sauvegarde
SEAMTECH_BACKUP_SECRET_KEY=<long-random-backup-secret>
SEAMTECH_BACKUP_BUCKET=seamtech-backups
# Encryption key: keep in an independent secret manager or offline escrow.
SEAMTECH_BACKUP_ENCRYPTION_KEY=<openssl-rand-base64-48>
```

### Storage identities: administrator vs application vs backup

`MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` are **provisioning credentials**.
They are given to the MinIO service and to
`scripts/provisionner_stockage.sh`, and to nothing else: the `web` and `worker`
services receive the dedicated application identity above, which can read and
write objects in `SEAMTECH_S3_BUCKET` only — no other bucket, no
administration operation, no permission. `docker-compose.yml` refuses to start
if `SEAMTECH_S3_ACCESS_KEY` / `SEAMTECH_S3_SECRET_KEY` are missing
(`${VAR:?message}`), so there is no silent fallback to the administrator. The
backup tool (`python -m seamtech_search.sauvegarde`) uses only its separate
endpoint, bucket, region and backup identity; it never falls back to the
application credentials or local MinIO in production. Every uploaded backup
object is encrypted on the server with the separately managed
`SEAMTECH_BACKUP_ENCRYPTION_KEY` before transfer. A production startup with a
missing endpoint/identity/key, or a local MinIO endpoint, fails closed unless
a local-target exception is explicitly enabled and logged.

Provision the bucket, the versioning and both restricted identities **before**
the first `docker compose up` — and, more importantly, **before any normal use of
the application** (a first real import is not the moment to discover that the
bucket does not exist). Then VERIFY, not just provision: with the application
identity, store one object and read its bytes back; `/health` must report
`s3_credentials: "dedie"`. Re-run after rotating any of these secrets:

```powershell
docker compose up -d minio          # MinIO must be running first
bash scripts/provisionner_stockage.sh
```

The script is idempotent and repeatable; it creates `SEAMTECH_S3_BUCKET` and
`SEAMTECH_BACKUP_BUCKET`, enables object versioning on both (the restricted
application identity cannot enable it itself), creates the two policies
(object read/write + bucket listing on their own bucket only), recreates the
two users with the secrets you supplied (that is the rotation procedure) and
checks anonymously that neither bucket is public. It refuses to run if the
application or backup credentials are the administrator ones, or if the two
identities are the same. It never prints a secret.

`GET /health` reports `s3_credentials` as `dedie`, `root_like` or `absent`:
`dedie` is the expected value, `root_like` means the administrator credentials
were reused or the demonstration `minioadmin` values are still in place.

Generate the random ones in PowerShell:

```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | ForEach-Object {[char]$_})
```

`SEAMTECH_ROOT_PATHS` is a path inside the container, not a Windows path. Put the
files to index below `data\DesignFiles`; Compose mounts that host directory as
`/app/data/DesignFiles`.

Start the complete stack with one command:

```powershell
docker compose up -d --build
```

The `web` service waits for healthy PostgreSQL, MinIO, and Redis. The `worker`
service (which actually executes imports) waits for the same three. The
`frontend` service waits for a healthy `web` service. Watch the real container
health state rather than assuming that a successful `up -d` means the
application is ready:

```powershell
docker compose ps
Invoke-WebRequest http://127.0.0.1:3000/api/health | Select-Object -Expand Content
```

The frontend health response should be HTTP 200 and report the backend health
payload. If a service is unhealthy, inspect its logs before restarting it:

```powershell
docker compose logs --tail 100 web worker frontend postgres minio redis
docker compose ps
```

### The worker service (why imports survive a restart)

`web` accepts imports but does **not** execute them: the environment sets
`SEAMTECH_WEB_WORKER_ENABLED=false`. Execution belongs to the `worker` service
(`python -m seamtech_search.worker_service`), which consumes the durable Redis
queue. Three consequences the operator should know:

* restarting or upgrading `web` (including `docker compose up -d --build web`)
  does not interrupt a running import;
* if Redis is unreachable, `SEAMTECH_REQUIRE_DURABLE_QUEUE=true` makes the API
  answer **503 and refuse the import** instead of accepting it and losing it —
  an honest refusal, visible in the UI;
* the `worker` healthcheck runs `--verifier`, which exits non-zero when Redis
  cannot be reached and prints the queue depth, the jobs per status, and the
  live workers. A worker that cannot work is therefore *unhealthy*, not green.
* `SEAMTECH_STORAGE_VERIFY_REREAD` (default `true`, passed to both `web` and
  `worker` by `docker-compose.yml`) controls whether an upload is verified by
  **reading the stored bytes back** (`GET` + SHA-256) before the local draft is
  deleted. Setting it to `false` does **not** speed anything up safely: with no
  read-back, every artifact is only "metadata echoed by us", which is not proof,
  so **the worker refuses to purge the local copy** and says why
  (`intégrité non prouvée (…) — copie locale conservée`). Leave it `true` unless
  you have a provider-side whole-object checksum and know that is what you rely
  on.

**Downloads from a workshop PC (do not expose the internal endpoint).** By
default the API serves report/download/`open` bytes itself, through the
authenticated endpoint the browser already talks to. That is deliberate: a
presigned URL is signed for the S3 endpoint the application uses, which in this
stack is `http://minio:9000` — a name that only exists inside the compose
network. Redirecting a workshop PC there fails with *name resolution* (this was
found by the two-container Compose test). If you *want* the cheaper presigned
redirect, expose MinIO on the LAN (TLS terminator in front) and declare the
endpoint browsers can reach:

```bash
SEAMTECH_S3_PUBLIC_ENDPOINT_URL=https://minio.atelier.local
```

Leave it empty and every download goes through the app; credentials and the
internal endpoint then never reach browser code, and downloads work from any
workshop PC.

**Directories the container user must be able to write to (real deployment
requirement).** `./data` and `./logs` are bind-mounted into `web` and `worker`,
which run as the non-root `seamtech` user of the image. If Docker creates those
directories for you, they belong to `root` and the application cannot write the
uploaded drafts, the generated reports or the quarantine — imports then fail
with a permission error that looks like a code bug. Create them and give the
container user ownership, once, before the first start:

```bash
mkdir -p data logs
uid=$(docker compose exec -T web id -u)   # once `web` is up, or read it from the image
gid=$(docker compose exec -T web id -g)
sudo chown -R "$uid:$gid" data logs
```

The CI `integration` job does exactly this before running the two-container
test, and asserts the container can really write into `/app/data` and
`/app/logs`.

Useful commands:

```powershell
# Is the worker able to work? (queue depth, jobs per status, live workers)
docker compose exec -T worker python -m seamtech_search.worker_service --verifier

# Failed imports, with the recorded reason (never a silent failure)
docker compose exec -T postgres psql -U seamtech -d seamtech_search -c `
  "SELECT id, status, attempts, claimed_by, failure_reason FROM import_jobs WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 20;"

# Queue depth as the API reports it
docker compose exec -T web python -c "import json,os,urllib.request;r=urllib.request.Request('http://127.0.0.1:8000/health',headers={'X-SEAMTECH-TOKEN':os.environ['SEAMTECH_AUTH_TOKEN']});print(json.dumps(json.load(urllib.request.urlopen(r))['queue'],indent=2))"
```

Full contract, limits and what is *not* guaranteed:
`docs/FILE_DURABLE.md`.

## Authentication

**Decision (audit issue #5): Option B — the UI has real sign-in.** This is
stated explicitly rather than left implicit, because the audit found the
frontend forwarding `SEAMTECH_AUTH_TOKEN` to the backend for *anyone* who could
reach it, with no login screen at all.

How it works:

- `/login` collects a single shared operator password (`SEAMTECH_UI_PASSWORD`)
  and `POST`s it to `/api/auth/login`.
- On success the frontend sets an **httpOnly, SameSite=Lax** session cookie
  (`seamtech_session`) containing an HMAC-SHA256-signed **v2** token, signed
  with `SEAMTECH_SESSION_SECRET`; old `v1.*` tokens are refused. Nominative
  sessions are stateful on the backend: PostgreSQL `session_ui` is the durable
  audit record and Redis is the live revocation registry. The rescue account
  remains the documented exception (no database row to revoke).
- Every route under `frontend/app/api/*` calls `requireAuth()` first and returns
  `401` without a valid session, so the backend token is never forwarded on an
  unauthenticated caller's behalf.
- `app/page.tsx` is a server component that redirects to `/login` when the
  session is missing, so the search screen is never rendered either.
- Sessions have an absolute lifetime `SEAMTECH_SESSION_HOURS` (default `8`)
  and an idle timeout `SEAMTECH_SESSION_IDLE_MINUTES` (default `30`). Logout
  and logout-all revoke server-side state immediately and return
  `Clear-Site-Data`; authenticated backend responses are `Cache-Control:
  no-store`. Any `401` received by the UI sends the operator back to `/login`
  with a `?next=` return path.
- Failed sign-ins are throttled in memory: 5 attempts per 5 minutes, then a
  5-minute lockout. This is per-process, not distributed — adequate for one
  operator on one container, and not a substitute for network-level controls.

Two routes are intentionally **not** gated:

| Route | Why |
| --- | --- |
| `/api/auth/*` | `login` creates the session + CSRF cookie; `logout`/`logout-all` are POST-only and must work when already signed out; `session` only reports whether the caller is authenticated. Other browser mutations require `X-CSRF-Token`. |
| `/api/health` | Target of the compose healthcheck and the CI probe. Unauthenticated callers get a static liveness payload only — **no** archive counts and **no** backend call — so the probe works without a session and leaks nothing. |

Required environment:

| Variable | Required | Purpose |
| --- | --- | --- |
| `SEAMTECH_UI_PASSWORD` | yes | The shared password typed at `/login`. Unset ⇒ login returns `503` and nobody gets in (fails closed). |
| `SEAMTECH_SESSION_SECRET` | yes | Signs the session cookie. Unset ⇒ a random per-process secret is used and sessions die on restart; a warning is logged. |
| `SEAMTECH_SESSION_HOURS` | no | Absolute session lifetime, default `8`. |
| `SEAMTECH_SESSION_IDLE_MINUTES` | no | Idle session timeout, default `30`. |
| `SEAMTECH_REQUIRE_REDIS_SESSIONS` | no | Set `true` in production: Redis session registry is mandatory and nominative auth fails closed with `503` when it is unavailable. |
| `SEAMTECH_SECURE_COOKIES` | no | Force the `Secure` cookie flag. Otherwise it is set automatically when `SEAMTECH_BEHIND_TLS_PROXY=true` or the request arrived over HTTPS. |

`docker-compose.yml` requires `SEAMTECH_UI_PASSWORD` and
`SEAMTECH_SESSION_SECRET` with `${VAR:?...}`, so `docker compose up` refuses to
start until they are set. Rotating `SEAMTECH_SESSION_SECRET` signs everybody out
immediately; rotating `SEAMTECH_UI_PASSWORD` takes effect on the next sign-in.

**Why not Option A (localhost-only)?** The compose file already binds every
published port to `127.0.0.1`, so Option A's binding change was already in
place, and `SEAMTECH_HOST=0.0.0.0` inside the `web` container is *required* for
the `frontend` container to reach it over the Docker network — removing it
breaks the stack rather than hardening it. That would have left only a README
warning, while this document and [TLS.md](TLS.md) both describe exposing the app
to the office LAN and to a VPS behind Caddy. Sign-in is the control that makes
those deployments safe; a warning does not.

### Lot 0b — audit journal and sensitive backend surfaces

On upgrade, migrations `024_sessions_redis` (marker, no DDL) and
`025_audit_logs` run automatically at startup. The latter creates the
append-only, hash-chained PostgreSQL `audit_logs` table and copies the legacy
`audit_log` history into it in chronological order. Keep both tables in
backups: `audit_log` still backs login lockout, `audit_logs` is the canonical
security journal and is **not** pruned by the historical retention job.

Operator scripts that call the backend directly must be reviewed: on
PostgreSQL, `/audit`, `/metrics`, `/preview`, `/maintenance/*`, `/ml/*` and the
search journal require a human administrator session (or the documented
`secours` identity behind the service token); piece/artifact bytes require a
live human session. Browser traffic already satisfies this through Next.js.
The local recette script keeps its nominative session after sign-in and sends
it on subsequent calls.

Rollback is a code revert plus redeploy; the additive `audit_logs` table can
remain in place (older code simply keeps using `audit_log`). Do not drop it
during rollback — it is evidence. A later redeploy of the Lot 0b code resumes
the hash chain from its last row.

### Lot 2 — canonical boat-model referential and search reindex

On upgrade, migration `026_boat_models_aliases` runs automatically at API
startup. It creates `boat_models`, `boat_model_aliases`,
`boat_model_merge_history` and `search_synonyms`, adds the nullable link
`bateau.boat_model_id`, copies the legacy `synonyme` rows, then backfills the
link from the historical `bateau.nom` labels with the tested Python canonical
key. Source labels are not rewritten. Folding case/accents/punctuation does
not merge distinct suffixes: `45`, `45.1` and `45 CC` remain separate until an
administrator explicitly records a reversible merge. Keep the four new tables
in PostgreSQL backups; the merge history is the evidence needed to undo a
merge.

After startup, measure first, then apply the operator reindex in a maintenance
window:

```bash
python -m seamtech_search.reindex_recherche --json --rapport reindex-lot2-avant.json
python -m seamtech_search.reindex_recherche --appliquer --json --rapport reindex-lot2-applique.json
```

The installed entry point is `reindex-recherche`. Simulation is the default:
it reports before/after counts but does not synchronize boats/synonyms or
refresh fiche vectors. Like the other operator CLIs, however, process startup
applies pending schema migrations before measuring — run the first command
after the backend upgrade, not as a supposedly schema-neutral pre-check.
`--appliquer` resynchronizes the boat referential and legacy synonyms, then
refreshes every fiche search text/vector. That final statement uses a bounded
30-minute batch timeout by default (`--statement-timeout-ms` or
`SEAMTECH_STATEMENT_TIMEOUT_MS`), not the 5-second interactive API timeout.
Accept the reindex only when the applied report shows
`bateaux_sans_modele: 0` (apart from deliberately blank historical labels,
which the service reports as ignored rather than inventing a model) and a
representative folded query such as `Bav. 45` returns the same canonical model
as `Bavaria 45` without also claiming `45.1` or `45 CC`.

Rollback is a code revert plus redeploy. The additive Lot 2 tables and
`bateau.boat_model_id` may remain in place: pre-Lot-2 code ignores them and
keeps reading the historical `bateau` labels. Do not drop
`boat_model_merge_history` during rollback; restoring a database backup is
only required if the business also wants to erase referential decisions made
after the upgrade.

### Lot 4a — document excerpt in fiche search results

Lot 4a has **no migration and no reindex command**. On upgrade, deploy the
backend and frontend together: `/recherche` adds `extrait_document` to each
result while keeping the legacy `extrait` field unchanged. The preview is
computed only for the displayed page from already-indexed PostgreSQL text:
an actually extracted linked document first (direct fiche link, source-PDF
path, or attachment), then a non-summary document chunk, then the fiche
fields with `source="fiche"`. Generated `resume_champs` vector chunks are
deliberately excluded so generated field summaries are never mislabelled as
source-document text. No document bytes are fetched and no external service
is called.

Accept the upgrade by signing in, searching for a term known to occur only in
an indexed PDF, and checking that its result card shows “Extrait du document”
with the term highlighted and the source filename. A browse/filter result
without extracted document text may honestly show “Aperçu des champs de la
fiche” instead. Rollback is a code revert plus redeploy; there is no schema
or data cleanup. During a mixed deployment, the new frontend falls back to
the legacy `extrait` only when an older backend omits `extrait_document`
entirely; an explicit Lot 4a `null` remains no preview.

### Lot 3a — structured sail extraction (`sail_extractions`)

On upgrade, migration `028_sail_extractions` runs automatically at API
startup on PostgreSQL. It only adds the `sail_extractions` table and its
indexes: existing fiches and boat labels are not rewritten, and the stored
boat model remains the **raw PDF label** (`modele_bateau_brut`). Canonical
resolution and human correction are Lot 3b; do not infer a boat-model link
from this table yet.

The migration does **not** backfill existing fiches. New fiche writes and
folder deposits upsert the normalized extraction in the same transaction,
and a deposit also links it to the source `documents` row and SHA-256.
Before accepting the upgrade, run the local gold report read-only and keep
its output with the deployment record (never commit a report generated from
company PDFs):

```bash
python scripts/rapport_extraction_or.py --format json \
  --sortie /var/tmp/rapport-extraction-or-lot3a.json
```

The versioned bench must report 102/102 at the default 100% threshold
(1042-EX Lot 3a 17/17 + historical fiche truth 74/74 + synthetic genoa
11/11). Then deposit or rewrite one unvalidated test fiche and check that
exactly one current `sail_extractions` row is linked to it; after a folder
deposit it must also carry the source document id and SHA-256. Existing
archive PDFs may be registered explicitly with `--enregistrer` and a local
manifest: this links by an existing fiche code, creates no fiche, and must
only be used with the exact source PDF. It is not a correction path and does
not replace the RG11 rules for validated/human-corrected fiches.

Rollback is a code revert plus redeploy of the pre-Lot-3a backend
(`b534723`) after a PostgreSQL backup. Leave `sail_extractions` and its
`schema_migrations` row in place: the older code ignores the additive table
and keeps reading the historical fiche tables. Do not drop the table during
rollback; restore the pre-upgrade backup only if the business explicitly
requires the exact pre-Lot-3a database state and accepts losing later writes.

### Lot 3b — boat-model resolution and extraction corrections

On upgrade, migration `029_extraction_liaison_corrections` runs automatically
at API startup on PostgreSQL. It adds the link columns to `sail_extractions`
(`boat_model_id`, `statut_liaison`, `methode_liaison`, `lie_le`, `lie_par`)
plus `extraction_corrections` and `extraction_motifs_appris`. The migration
resolves nothing by itself: existing extractions stay `non_resolu` (or
`sans_modele` when no label was read) until new writes auto-resolve them or
an approver presses “Résoudre le lot” on `/extractions`. Automatic linking
only ever uses exact proof (canonical key, learned alias, the fiche's own
linked boat); prefix/fuzzy candidates stay `ambigu` for a human decision.

Acceptance check after upgrade: sign in as an approver, open `/extractions`,
run the batch resolution, and confirm no `ambigu` row was linked without a
decision. Then link one extraction by hand and deposit (or rewrite) another
extraction with the same raw label: it must come back `lie_automatique` with
method `alias_exact` — that is the local learning loop working.

Rollback is a code revert plus redeploy of the pre-Lot-3b release (`480ecea`)
after a PostgreSQL backup. The 029 columns and tables are additive and are
ignored by the older code; learned aliases live in the Lot 2 referential and
stay valid; approver link/correction history stays in the database but is
invisible to the older release. Restore a pre-upgrade backup only on an
explicit business decision, accepting the loss of approver decisions made
since the upgrade — otherwise fix forward.

### Lot 4b — sail comparison (Function A)

No migration and no writes: this lot only adds read-only comparison routes
(`/comparaison-voiles`, `/comparaison-voiles/candidats`) and the
`/comparaison` screen. Deploy backend + frontend together. Acceptance check:
open `/comparaison`, compare two known sails and verify one delta by hand
(lengths show Δ in cm and % against sail A); then confirm an unlinked
extraction proposes no “same model” candidate (`raison = non_liee`).
Rollback is a plain code revert to the Lot 3b release (`21de51b`) — the lot
wrote nothing to the database, so there is no data cleanup.

### Lot 5 — reuse confidence (Function B)

Migration 030 adds one table (`evaluations_confiance`); it applies at backend
startup. Deploy backend + frontend together. Acceptance check: open
`/confiance`, pick a linked sail with at least five same-model/type peers,
evaluate as approver and verify one median by hand; then confirm a sail with
fewer than five peers shows “Données insuffisantes (N/5)” with no percentage,
and that the persisted evaluation appears in the history. Rollback is a code
revert to the Lot 4b release (`98fce87`); the `evaluations_confiance` table
then stays in the database, invisible to the older release. Restore a
pre-upgrade backup only on an explicit business decision, accepting the loss
of evaluations recorded since the upgrade — otherwise fix forward.

## Office LAN access

The default deployment is safe for a local-only installation: all published
ports are bound to loopback. For office access, put a real TLS terminator (Caddy,
IIS, or Nginx) in front of `http://127.0.0.1:3000` and give users an HTTPS URL.
Forward the original `Host` and `X-Forwarded-Proto` headers. Install the issuing
CA certificate on office client machines when using an internal certificate.

The compose default for `SEAMTECH_BEHIND_TLS_PROXY` on the **web** service is
`true`: the documented office deployment is served through the TLS terminator
described above, and `web` must bind `0.0.0.0` so the frontend container can
reach it — the backend refuses a non-loopback bind + auth token +
`behind_tls_proxy=false`, so `false` would make the one-command deployment
fail to start. If you run the backend strictly localhost-only, set
`SEAMTECH_BEHIND_TLS_PROXY=false` in `.env`. Do not set it to `true` unless a
TLS proxy is actually in front of the app — doing so on an exposed, un-proxied
port lets forwarded-header spoofing bypass the app's own scheme checks.

(The frontend service defaults to `false` on purpose: its flag only decides
the session cookie's `Secure` flag, and the default loopback plain-HTTP
deployment must still let the browser keep the cookie. `auth.ts` additionally
honours `SEAMTECH_SECURE_COOKIES` and `X-Forwarded-Proto`, so a TLS
deployment gets Secure cookies either way. Set the variable explicitly to
give both services the same value.)

See [TLS.md](TLS.md) for Caddy, Nginx, and Cloudflare Tunnel examples. The
reverse proxy should publish only the frontend; keep PostgreSQL, Redis, MinIO,
and the backend on their loopback/container network endpoints.

## Optimistic locking between workstations (mandatory by default)

`SEAMTECH_REQUIRE_REVISION=true` (compose default, and the safe default of
`AppConfig`) makes the revision a **precondition**:

* a correction without `revision` → **428**, nothing written (a failed revision
  read on a workstation must never silently disable the anti-overwrite guard);
* a correction with a stale revision → **409**, the colleague's value is kept;
* a DECISION (valider / rejeter / rouvrir / batch) with a stale revision → **409**,
  nothing written to the audit journal: a worker can never approve a value they
  did not re-read;
* `GET /fiches/{code}/etat` returns status + revision + fields **from one
  snapshot**, so the revision on screen always matches the values on screen.

Setting it to `false` is only for an identified legacy script; the workshop UI
always sends the revision it displays, so it needs no relaxation.

## Offline verification before the workshop (RG14_EXCEPTION, tooling only)

The workshop server has no Internet access. Reading the configuration does not
prove that: the automated check **executes** the essential workflows with every
outbound Python connection blocked and reports what happened.

**Scope of that script (do not overstate it).** It patches Python `socket`
calls inside ITS OWN process: it covers neither the browser, nor Next.js, nor a
separate worker process, nor native libraries (part of libpq) and subprocesses.
A green run means "this Python process reached nothing external", nothing more.
The full-stack proof is separate: the CI job `hors-ligne-reel` runs the real
stack (web + **separate worker** + PostgreSQL + Redis + local MinIO) with the
application account's egress actually REJECTED by iptables and drives the
browser through import, search, PDF preview, original + generated-report
downloads and validation; it then asserts the reject counter is still 0 (no
hidden external dependency was even attempted). Three details make that proof
hold up:

* **the negative control PROVES the rule**, it does not assume it: the host is
  resolved from the application account first (so DNS is not the cause), the
  controlled request is sent to the **literal address** (no DNS in the request),
  and the rule's REJECT **counter must increase** — a failed request alone could
  be a broken resolver or a dead link;
* **IPv6 is handled explicitly**: the IPv4 rule says nothing about IPv6. When the
  runner has a global IPv6 route, an `ip6tables` chain is installed for the same
  account and checked the same way; when it has none, the job proves there is no
  IPv6 path before concluding;
* **the covered processes are named**: every process whose real uid is the
  application account — `web`/API, the separate `worker` and the Next.js
  production server, plus anything they spawn (OCR/external tools) — is covered,
  IPv4 and IPv6. Chromium/Playwright (runner user) is NOT firewall-covered; the
  guarantee for the page itself is the e2e assertion that no external request is
  even attempted. Loopback stays open on purpose (the stack talks to itself).

Neither replaces the workshop acceptance (real workstations, cable unplugged).

```bash
# 1. What is provisioned? (no blocking) — says REQUIRED vs OPTIONAL per capability
python scripts/verifier_hors_ligne.py --inventaire

# 2. Run the essential workflows with the outside world blocked
export SEAMTECH_DATABASE_URL=postgresql://seamtech:...@127.0.0.1:5432/seamtech_search
export SEAMTECH_REDIS_URL=redis://127.0.0.1:6379/0
python scripts/verifier_hors_ligne.py --executer --rapport /tmp/hors-ligne.json

# 3. Diagnostic only: do NOT block, but LIST every external connection attempted
python scripts/verifier_hors_ligne.py --executer --autoriser-externe
```

What it exercises, against the real local stack (PostgreSQL + Redis, plus MinIO
when `SEAMTECH_S3_ENDPOINT_URL` is set): application start-up, nominative
sign-in, a real folder import with file accounting, report download, dossier
deposit (fiche + pieces), human correction with the optimistic lock (a stale
correction is refused), search visibility of the deposited fiche, PDF preview
and original download, and `/open`. Zero external connections are expected; if
any is attempted, the target host:port is **named** in the report.

Capabilities that are absent are reported as OPTIONAL with their exact
consequence (OCR tier 3 without `tesseract -l fra`, image rendering without
`pdftoppm`, vector search without the e5 models, container images without
Docker) — never silently worked around. Provision everything the workshop needs
**before** the network is cut:

```bash
pnpm install --frozen-lockfile && pnpm build     # frontend
python -m seamtech_search.ml.telecharger         # e5-small ONNX weights (operator command)
bash scripts/construire_image_minio.sh           # MinIO image, if built locally
```

Two limits are stated in the tool itself and must not be glossed over:
the guard intercepts **Python** connections (urllib, boto3, redis-py…), not
C-library ones (libpq), so `--inventaire` additionally checks that the
configured database/Redis/S3 endpoints are loopback or private; and this
automated check **does not replace** the workshop acceptance (real server,
physically unplugged network, three real workstations, human judgement).

The tool imports `socket`/`urllib` on purpose — its job is to intercept and
block outbound connections. That is the documented `RG14_EXCEPTION` (see
`tests/test_garde_fous_preparation.py`); it is never imported by the service.

## Updates and shutdown

Pull a reviewed revision, then rebuild the application images. Compose preserves
the named data volumes and restarts services in dependency order. The `worker`
service is rebuilt and restarted too; an import in progress is finished by the
old container or, if it is killed, resumed by the new one once its claim
expires (≤ 5 min by default):

```powershell
git pull
docker compose pull
docker compose up -d --build
docker compose ps
```

The backend image installs system packages and the pinned Python dependencies
**before** copying application sources, with BuildKit cache mounts for apt and
pip. A code-only update should therefore reuse those dependency layers instead
of downloading every wheel again. The defaults tolerate a slow workshop
network (pip: 120 s read timeout, 10 retries; apt: 5 retries). If a package CDN
still stalls, rebuild once with larger build-only values, for example
`docker compose build --build-arg PIP_DEFAULT_TIMEOUT=180 --build-arg PIP_RETRIES=15 web worker sauvegarde`,
then start the services normally. Do not edit pinned dependency versions to
work around a download timeout.

To stop the stack without deleting data:

```powershell
docker compose down
```

Do **not** use `docker compose down -v` during normal maintenance. The `-v`
option deletes the PostgreSQL and MinIO named volumes.

### Reindexing is safe (`index --rebuild`, E-40 fixed)

Rebuilding the index used to be impossible on a populated PostgreSQL database:
`DROP TABLE documents` was refused (`chunk` and `fiche_piece_jointe` reference
it) and the rollback then failed too, hiding the original error. It now picks one
of two modes, and says which one in the log:

* **`recreation`** — no table references `documents`: the table is rebuilt from
  scratch (the historical behaviour, harmless here);
* **`en_place`** — at least one table references it: the table is **kept with
  its ids** (`chunk` attachments and fiche attachments stay resolvable), every
  file is re-extracted, and a file that disappeared from disk is only removed
  when nothing references it. A document still referenced by a fiche is kept and
  the reason is logged.

A failed or interrupted scan restores the pre-scan snapshot with the original
ids; if that restore itself fails, the snapshot is **kept** so the state stays
recoverable, and the error raised is still the original one (the rollback
failure is attached as a note, never substituted for it). Proofs, all on real
PostgreSQL 16.2: `tests/test_rebuild_index_postgres.py` (CLI end to end,
attachments, search + download path, interrupted scan, failed rollback) and
`tests/test_rebuild_index.py` (SQLite).


## Backups and recovery

Production deployments use the canonical root runbook `DEPLOYMENT.md` and
`docker-compose.prod.yml`, with `deploy/.env.production.example` as the template.
It publishes only the frontend entrypoint; PostgreSQL, Redis, web, worker and the
backup scheduler stay on the private network. Service memory limits total at most
12 GiB, and JSON logs are rotated. `SEAMTECH_ALLOWED_HOSTS` must contain both the
public hostname forwarded by the TLS entrypoint and the internal Compose service
name `web`: the frontend calls FastAPI at `http://web:8000`. Start with
`docker compose --env-file deploy/.env.production -f docker-compose.prod.yml up -d --build`.

**Scheduled by default (Lot PROD).** The `sauvegarde` compose service runs the
proven backup machinery (`seamtech_search.sauvegarde`: dump + archive
inventory + manifest + retention + off-site upload) on a schedule: it checks
every `SEAMTECH_BACKUP_VERIFICATION_MINUTES` (60) and backs up whenever the
last successful manifest is older than `SEAMTECH_BACKUP_INTERVAL_HEURES` (24),
keeping up to 7 daily and 4 weekly complete backups. Automatic pruning stays
disabled until a coordinated database/files restore has actually passed
manifest verification; the restore path writes the evidence, not an operator
flag. Dumps and manifests land in `data/backups` — the same folder `/health`
reads. Production off-site transfer requires a separate endpoint, bucket,
region, identity and encryption key. A failed run never kills the scheduler:
it logs and retries at the next check.

All backup objects are encrypted client-side before upload. This implementation
uses GPG symmetric encryption: `SEAMTECH_BACKUP_ENCRYPTION_KEY` is the passphrase
(not an asymmetric keypair). **If that passphrase is lost, the encrypted backups
cannot be recovered.** Keep it in a password manager outside the server and in a
separate offline recovery copy, never in the backup bucket, repository, or on the
disk holding the backup. Test recovery from a fresh machine with only the
encrypted backup and the independently retrieved passphrase. For recovery, fetch
the encrypted objects, then use the normal
`python -m seamtech_search.sauvegarde restaurer --coordonnee` command;
the restore code decrypts in a private temporary directory and verifies the
manifest hashes before writing to the target. The end-to-end encrypted restore
check is part of CI, using synthetic data only.

For an additional copy on a separately mounted disk, configure a provider-
neutral `rclone` remote out-of-band, then run:

```bash
SEAMTECH_RCLONE_SOURCE='<remote:path-to-backups>' \\
  scripts/puller_sauvegardes_hors_site.sh /mnt/external-backup
```

This is a pull-only copy of encrypted objects; it does not store the decryption
key or delete remote data.

### Verifying that backups actually happen (Lot 13.2)

The service above is scheduled, but **nothing consumed its status**. `/health`
can answer `backup.statut: "ancienne"` indefinitely and no one is told: a
backup that fails silently every day for a year is indistinguishable from one
that works — until the day you need it.

Two traps make this worse than it looks:

1. **`"ok"` is returned even for a purely local copy.** In `etat_sauvegarde`,
   the « local only » warning is set *after* the status is computed, so a copy
   sitting on the same disk as the data is reported as `"ok"`. That is exactly
   the scenario that matters most: if the server dies, the backup dies with it.
   **A copy on the same machine is not a backup.**
2. **A partial copy is worse than no copy** — it reassures. Status
   `"non_qualifiee"` exists for that case and must not be read as success.

The verifier closes the loop. It reads the *same* state as `/health` — not a
parallel variant — and returns an exit code a supervisor can consume:

```bash
python scripts/verifier_sauvegarde_quotidienne.py            # verdict, exit 0/1
python scripts/verifier_sauvegarde_quotidienne.py --json     # for monitoring
```

It is **strict by default**: a local-only copy is a *failure*. Schedule it —
the command is only useful once something runs it every day:

```cron
17 7 * * *  cd /srv/seamtech && python scripts/verifier_sauvegarde_quotidienne.py --json \
              | logger -t seamtech-sauvegarde
```

Any non-zero exit means the protection is not proven. Wire the exit code to
whatever alerts you; the script deliberately does not send notifications
itself, so the alerting stays in the operator's hands.

`--autoriser-locale` accepts a local-only copy (e.g. dumps written to a network
mount). It prints a loud warning and stays visible in your crontab — that line
*is* the record of the accepted risk. It never forgives an old or partial
backup: only the location question is covered.

Back up PostgreSQL and MinIO together so the index and document objects remain
consistent. The repository includes PowerShell helpers for PostgreSQL backups;
run them from an elevated or appropriately permissioned PowerShell session and
store the resulting files off the deployment machine. Also back up the MinIO
volume or use an S3-compatible bucket with its own retention and backup policy.
Which version is running is always answerable without a shell: `/health`
reports `version`.

Before an upgrade, record the running image and schema state:

```powershell
docker compose ps
docker compose exec postgres psql -U seamtech -d seamtech_search -c "SELECT version FROM schema_migrations ORDER BY version;"
```

Schema migrations run at API startup. Keep the old database backup until the
new stack has passed the frontend health check and a representative search.

## Troubleshooting checklist

- **Compose refuses to parse:** confirm every `:?` variable in `.env` is set,
  especially `REDIS_PASSWORD`, `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`,
  `SEAMTECH_S3_ACCESS_KEY`, `SEAMTECH_S3_SECRET_KEY`, and `SEAMTECH_AUTH_TOKEN`;
  run `docker compose config --quiet`.
- **Uploads fail with `AccessDenied` / an empty `seamtech-documents`:** the
  buckets and restricted identities have not been provisioned in this
  environment. Run `bash scripts/provisionner_stockage.sh` (see
  [Storage identities](#storage-identities-administrator-vs-application-vs-backup)),
  then `docker compose up -d --build web worker`.
- **`/health` reports `s3_credentials: root_like`:** the administrator
  credentials were reused for the application. Provision the dedicated
  identity and put it in `.env`; do not "fix" this by granting the
  administrator credentials to `web`/`worker`.
- **Imports stay `pending` / the queue grows:** the `worker` service is the only
  consumer. Check `docker compose ps worker` and
  `docker compose exec -T worker python -m seamtech_search.worker_service --verifier`.
  Exit code 2 means Redis is unreachable from the worker; fix Redis before
  relaunching imports.
- **An import is refused with HTTP 503:** this is deliberate. `web` requires a
  durable queue (`SEAMTECH_REQUIRE_DURABLE_QUEUE=true`) and Redis is down, so
  nothing was accepted. Bring Redis back and submit again — no partial job was
  created.
- **`web` is unhealthy:** inspect `docker compose logs web postgres minio redis`.
  Confirm the three dependency containers are healthy and that the credentials
  in `.env` match the first-created volumes.
- **Frontend is unhealthy:** inspect both `frontend` and `web` logs. The frontend
  health route calls the backend over the internal Compose network and requires
  the shared auth token.
- **Files are not found:** verify that host files are below `data\DesignFiles`
  and that `.env` uses the container path `/app/data/DesignFiles`.
- **Clients cannot connect:** verify the TLS proxy and its certificate, then
  check that Windows Firewall allows the proxy's HTTPS port. Do not change the
  Compose loopback bindings to expose internal services directly.

For a clean diagnostic report, collect `docker compose ps` and the relevant
service logs; do not include `.env` or credentials in bug reports.

## Privilèges PostgreSQL requis par la couche métier (Lot A, migrations 006-009)

La couche métier « fiches » (migrations 006-009) exige deux capacités du rôle PostgreSQL, par ordre de
préférence :

1. **Image préconfigurée (recommandé)** : `pgvector/pgvector:pg16` (docker-compose et CI la fournissent)
   avec le rôle superutilisateur du conteneur (`POSTGRES_USER`) — `CREATE EXTENSION` réussit alors
   directement.
2. **Extensions préinstallées par l'administrateur** (hébergement managé, rôle non superutilisateur) :
   demander à l'administrateur d'exécuter, une fois par base :
   `CREATE EXTENSION vector;` — obligatoire (les colonnes `vector(384)` de `chunk` et `documents`
   ne peuvent pas se dégrader) ;
   `CREATE EXTENSION pg_trgm;` — recommandé (tolérance aux fautes) ;
   `CREATE EXTENSION unaccent;` — recommandé (recherche insensible aux accents, migration 005).

   **Constater et provisionner en une commande** (Lot 12) :

   ```bash
   export SEAMTECH_DATABASE_URL=postgresql://role-privilegie@hote:5432/base
   python scripts/provisionner_extensions.py             # constat seul
   python scripts/provisionner_extensions.py --appliquer # crée ce qui manque
   ```

   Le script est idempotent et **rend le code 1** si une extension recommandée
   manque : un déploiement doit s'arrêter sur un prérequis absent, pas démarrer
   avec une recherche amoindrie. Enchaînez-le avant la mise en service, avec un
   rôle qui a le droit de créer les extensions — c'est tout l'intérêt : au
   démarrage, l'application tente la même opération, et si son rôle n'est pas
   privilégié elle *dégrade* au lieu d'échouer. Ce script déplace la question
   au moment où l'on peut encore agir.

Comportements constatés et testés (`tests/test_migrations_metier.py`) :

- **`vector` non disponible** (extension non « trusted » : refusée à un rôle non superutilisateur) :
  la migration 006 échoue FATALEMENT avec un message actionnable nommant les deux actions ci-dessus.
  C'est voulu : sans `vector`, il n'existe pas de schéma métier possible ; les migrations restent
  fatales au démarrage (choix durci du dépôt).
- **`pg_trgm` non installable** (extension « trusted », mais le privilège CREATE sur la base manque) :
  la migration 007 continue SANS les index trigrammes et journalise l'avertissement
  « pg_trgm indisponible … tolérance aux fautes désactivée » — la recherche plein-texte et les
  mots-clés restent opérationnelles.
- **`unaccent` non installable** : la configuration de recherche effective se résout au démarrage et
  se dégrade vers `simple` (choix de conception de `main`, migration 005) ; la colonne générée
  `chunk.tsv` reçoit la configuration EFFECTIVE injectée au moment de la migration — jamais un nom
  en dur. Vérification : `test_role_limite_migrations_passent_si_vector_preinstalle`.

Diagnostic : `/health` expose `schema_migrations`, `schema_metier_a_jour` et la présence effective
(`pg_extension`) de `vector` / `pg_trgm` / `unaccent` — c'est l'indicateur « installation à jour ».
