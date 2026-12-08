# Sécurité applicative — état du code

> Politique de signalement et durcissement : [SECURITY.md](../SECURITY.md).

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
  [docs/DEPLOYMENT.md](DEPLOYMENT.md#authentication) for the decision and the two deliberate
  exceptions (`/api/auth/*`, and `/api/health`'s count-free liveness payload).

---
