# Image and filesystem scan exceptions

The CI scanner runs with `--ignore-unfixed` and fails on fixable HIGH/CRITICAL
findings. Exceptions are narrowly scoped, documented here, and must expire;
blanket ignores are prohibited.

## Accepted exception

| ID | Scope | Reason and compensating control | Authorization / review | Expiry |
|---|---|---|---|---|
| `AVD-DS-0002` (`DS-0002`) | `deploy/postgres.Dockerfile` only | The derived PostgreSQL image intentionally starts as root so the inherited official Postgres entrypoint can initialize and set ownership on `PGDATA`, then re-exec the server as `postgres` through `gosu`. The exception does not apply to other Dockerfiles or built images. | Explicitly authorized by the user in this task on 2026-10-23; review owner: SEAMTECH maintainers. | 2027-01-31 |

The upstream `docker-library/postgres` 16/bookworm entrypoint performs the root
handoff with `exec gosu postgres ...`; the pgvector-derived image inherits that
entrypoint. Revalidate the pinned image's entrypoint and startup behavior before
the expiry date. The machine-readable, path-scoped exception is in
`.trivyignore.yaml`; remove it as soon as the upstream behavior or image design
no longer requires root at entrypoint startup.

All other Trivy HIGH/CRITICAL findings remain blocking. Every exception must
record the finding ID, exact scope, justification, authorization/review owner,
and expiry; no broad or unbounded ignore is accepted.
