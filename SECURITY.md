# Security policy and operator responsibilities

## Supported security contact

Report suspected vulnerabilities privately to the repository owner through
GitHub's private vulnerability reporting feature (if enabled) or another
pre-arranged private channel. Do not open a public issue containing exploit
steps, client data, credentials, or unredacted logs. Include affected revision,
impact, reproduction in synthetic data, and a safe contact method.

## Deployment baseline

- Use `docker-compose.prod.yml` and a maintained Docker host. Only the frontend
  entrypoint is published; keep its port behind TLS and a firewall/reverse proxy.
- Set a non-empty, exact `SEAMTECH_ALLOWED_HOSTS` list and unique secrets from
  `deploy/.env.production.example`. Keep environment files out of Git and limit
  read access to the deployment operator.
- Keep application storage and backup storage separate, with restricted
  identities. The backup destination must be independent of the application's
  local MinIO volume unless the explicitly logged temporary exception is set.
- GPG-encrypt backups before upload. Store the symmetric passphrase in a password
  manager outside the server plus an independent offline recovery copy. **Loss of
  the passphrase makes those backups unrecoverable.** Test recovery from a fresh
  machine with only the encrypted backup and independently retrieved passphrase.
- Keep CI corpora synthetic. Do not provide real client paths, credentials, or
  data to CI. Do not put secrets in issue reports, build arguments, or logs.
- Apply updates only after checking CI and a recent restore proof. Preserve a
  known-good image set and never use `docker compose down -v` as routine rollback.

## Data confidentiality and Git history

A secret removal from the current tree does not remove it from Git history,
clones, forks, caches, or downloaded archives. Rotate exposed credentials first;
history rewriting and repository visibility changes require explicit owner
approval. Client files found in Git history are a separate public-release blocker:
anyone who already cloned or forked the repository may retain copies, and a
history purge cannot revoke them. Treat any affected data as disclosed and
follow the data owner's incident process.

## Security findings and claims

This policy is not a certification, penetration test, or guarantee that a
particular deployment is secure. Audit approval only means the approved scope
was reviewed; “no P0” means no critical finding was identified in that audit.
Runtime safety depends on operator configuration, host patching, access control,
backup key custody, and successful restore exercises. See `DEPLOYMENT.md` and
`docs/SECURITY_EXCEPTIONS.md` for deployment and documented scan exceptions.
