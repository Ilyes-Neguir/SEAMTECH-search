<div align="center">

# SEAMTECH Search

**Archive technique de voilerie : importer, extraire, valider, retrouver, comparer.**

*Internal technical-archive platform for a sail loft: ingest fabrication files, extract measurements, validate with an audit trail, search and compare.*

![version](https://img.shields.io/badge/version-1.0.0-0a7d76) ![python](https://img.shields.io/badge/python-3.10%2B-3776ab) ![next](https://img.shields.io/badge/Next.js-16-000000) ![postgres](https://img.shields.io/badge/PostgreSQL-16%20%2B%20pgvector-336791) ![licence](https://img.shields.io/badge/licence-propri%C3%A9taire-lightgrey)

<img src="docs/assets/ecran-login-nuit.png" alt="Écran de connexion SEAMTECH Search, quart de nuit, avec la voile 3D" width="860">

</div>

## À quoi ça sert

Une voilerie technique accumule des dossiers de fabrication : fiches PDF de spinnakers, génois et grand-voiles, croquis, plans, photos. SEAMTECH Search les transforme en base consultable :

1. **Import** : on dépose un dossier (ou une année complète) ; chaque fiche est reconnue, ses pièces jointes sont rattachées.
2. **Extraction** : les cotes sont lues par gabarit, chaque valeur garde sa provenance (page, zone, moteur OCR).
3. **Validation** : un approbateur nominatif vérifie et corrige. Chaque décision est tracée (« qui a validé quoi »).
4. **Recherche et comparaison** : par code, voile, client, matière ou dimension ; comparaison de voiles côte à côte avec écarts calculés.

Principe de conception : **rien n'est inventé**. Un écart est calculé, une valeur illisible reste « — ».

## Captures

| Recherche (quart de nuit) | Import de dossier |
|---|---|
| <img src="docs/assets/ecran-recherche-nuit.png" alt="Recherche de fiches"> | <img src="docs/assets/ecran-nouveau-nuit.png" alt="Dépôt d'un dossier complet"> |

L'interface existe en deux « quarts » : **jour** (toile claire, encre marine) et **nuit** (encre de mer, vert lagon). Charte : [`DESIGN.md`](DESIGN.md).

## Pile technique

| Couche | Technologies |
|---|---|
| Interface | Next.js 16, React 19, Tailwind CSS 4, WebGL maison (voile 3D, 0 dépendance) |
| API | FastAPI, authentification par comptes nominatifs, sessions httpOnly |
| Traitement | Worker séparé, file Redis durable (reprise, dead-letter), OCR par étages |
| Données | PostgreSQL 16 + pgvector (recherche plein texte et métier), journal d'audit chaîné SHA-256 |
| Fichiers | Stockage S3 (MinIO, Cloudflare R2 ou AWS), vérification taille + SHA-256 à chaque dépôt |
| Exploitation | Docker Compose, sauvegardes chiffrées, CI GitHub Actions |

Détail : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Démarrage rapide

Prérequis : Docker avec Compose v2.

```bash
cp .env.example .env
# Renseigner au minimum : POSTGRES_PASSWORD, MINIO_ROOT_USER, MINIO_ROOT_PASSWORD,
# REDIS_PASSWORD, SEAMTECH_AUTH_TOKEN, SEAMTECH_UI_PASSWORD, SEAMTECH_SESSION_SECRET
bash scripts/construire_image_minio.sh   # image MinIO locale (plus aucun registre ne la publie)
docker compose up -d
```

| Service | URL |
|---|---|
| Interface | http://localhost:3000 (connexion sur `/login`) |
| API | http://localhost:8000 (`/live`, `/ready`, `/health`, `/metrics`) |
| Console MinIO | http://localhost:9001 |

Démarrage sans Docker (poste Windows ou développement) : [`GUIDE_DEMARRAGE_LOCAL.md`](GUIDE_DEMARRAGE_LOCAL.md).

### Développement de l'interface

```bash
cd frontend
pnpm install
pnpm dev            # http://localhost:3000
pnpm build          # build de production
pnpm test:unite     # tests unitaires (contrastes, logique pure)
pnpm test:e2e       # parcours Playwright (accessibilité axe-core comprise)
```

## Tests

```bash
ruff check .
pytest -q -m "not postgres and not s3 and not perf and not recette_corpus and not integration_docker and not redis_queue"
```

Les tests qui exigent un service le déclarent par marqueur (`postgres`, `s3`, `redis_queue`, `perf`). Procédures complètes : [`docs/VERIFICATION.md`](docs/VERIFICATION.md).

## Organisation du dépôt

```
seamtech_search/   API FastAPI, worker, extraction de fiches, OCR, comptes, sauvegardes
frontend/          Interface Next.js et proxy authentifié
tests/             Suite Pytest
scripts/           Sauvegarde, restauration, recette, benchmarks
docs/              Documentation (API, déploiement, ADR, recette)
config/ deploy/    Modèles de configuration, fichiers de déploiement
sample_data/       Dossiers synthétiques de démonstration et de test
```

Plan complet : [`docs/STRUCTURE.md`](docs/STRUCTURE.md).

## Documentation

| Document | Contenu |
|---|---|
| [`docs/API.md`](docs/API.md) | Référence de l'API |
| [`docs/CONFIGURATION.md`](docs/CONFIGURATION.md) | Variables d'environnement |
| [`DEPLOYMENT.md`](DEPLOYMENT.md) | Déploiement : options et recommandation |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Runbook de production (Compose) |
| [`docs/TLS.md`](docs/TLS.md) | Proxy TLS et durcissement réseau |
| [`docs/SECURITE_APPLICATIVE.md`](docs/SECURITE_APPLICATIVE.md) | Contrôles de sécurité dans le code |
| [`docs/FILE_DURABLE.md`](docs/FILE_DURABLE.md) | File d'import durable |
| [`docs/adr/`](docs/adr/) | Décisions d'architecture |
| [`docs/archive/`](docs/archive/) | Rapports datés (historique, à relire avant de s'y fier) |
| [`PRODUCT.md`](PRODUCT.md) · [`DESIGN.md`](DESIGN.md) | Vision produit et système de design |
| [`CHANGELOG.md`](CHANGELOG.md) | Historique des versions |
| [`SECURITY.md`](SECURITY.md) | Signalement de vulnérabilités |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Contribuer |

## Sécurité

Connexion obligatoire sur toutes les routes, rôles par compte, journal d'audit append-only, conteneurs non-root, secrets obligatoires au démarrage. Ne **jamais** versionner de document client réel : les jeux de `sample_data/` sont synthétiques. Détail : [`SECURITY.md`](SECURITY.md).

## Licence

Propriétaire interne SEAMTECH. Tous droits réservés.
