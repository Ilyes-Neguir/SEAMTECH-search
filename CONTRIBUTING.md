# Contribuer

## Flux de travail

1. Créer une branche depuis `main` : `feat/…`, `fix/…`, `docs/…`, `chore/…`.
2. Commits au format *Conventional Commits* (`feat(frontend): …`, `fix(api): …`).
3. Ouvrir une pull request ; la CI doit être verte avant fusion.

## Avant d'ouvrir une PR

```bash
ruff check .
pytest -q -m "not postgres and not s3 and not perf and not recette_corpus and not integration_docker and not redis_queue"
cd frontend && pnpm install --frozen-lockfile && pnpm test:unite && pnpm build
```

Pour une modification d'interface : lancer aussi `pnpm test:e2e` (accessibilité axe-core incluse) et vérifier les deux quarts (jour et nuit).

## Règles du dépôt

- **Aucun document client réel dans Git**, ni dans un test, ni dans un exemple. Utiliser `sample_data/` (synthétique) et `scripts/generer_fiche_reference_synthetique.py`.
- Aucun secret dans le dépôt : `.env` est ignoré, seuls les `*.example` sont versionnés.
- Dépendances épinglées ; une montée de version se reflète dans `pyproject.toml` **et** `requirements*.txt`.
- Interface : jetons de couleur uniquement (`app/globals.css`), jamais de `text-…/80` sur du texte (le contraste se divise ; voir `frontend/lib/contraste.test.ts`). Pas de tiers externe, tout est servi localement.
- Tests Python sélectionnés par **marqueur**, jamais par nom.

## Signaler un problème de sécurité

Voir [`SECURITY.md`](SECURITY.md). Ne pas ouvrir d'issue publique.
