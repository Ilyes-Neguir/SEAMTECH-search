# Configuration

> Variables d'environnement et fichiers de configuration. Modèle complet : [`.env.example`](../.env.example).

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
| `SEAMTECH_BEHIND_TLS_PROXY` | Allow non-localhost binding with token auth when a TLS terminator is in front | config default `false`; compose: web `true`, frontend `false` (different purposes — see [`TLS.md`](TLS.md)) |
| `SEAMTECH_S3_ENDPOINT_URL`, `SEAMTECH_S3_BUCKET`, `SEAMTECH_S3_ACCESS_KEY`, `SEAMTECH_S3_SECRET_KEY` | S3 | — |
| `SEAMTECH_REDIS_URL` | `redis://:password@host:6379/0` | — |
| `SEAMTECH_MIN_FREE_BYTES` | Disk floor | 1GB |
| `SEAMTECH_RATE_LIMIT_PER_MINUTE` | — | 600 |

`config.example.json` now uses Linux path `/data/SEAMTECH/DesignFiles`, no hardcoded `minioadmin`.

---
