# Structure du dépôt

```
SEAMTECH-search/
├── seamtech_search/        # Paquet Python : API FastAPI, worker, indexation, extraction de fiches (fiches/), OCR (ocr/), IA locale (ml/), sauvegardes, comptes
├── frontend/               # Interface Next.js 16 / React 19 et proxy authentifié (app/, components/, lib/, e2e/)
├── tests/                  # Suite Pytest
├── scripts/                # Outillage : sauvegarde/restauration, recette, qualification, benchmarks, inventaire d'archive
├── ci/                     # Fichiers de contrôle de la CI
├── config/                 # Modèles de configuration (config.example.json, lexique des fiches)
├── deploy/                 # Fichiers de déploiement
├── donnees/                # Données de référence
├── sample_data/            # Dossiers clients synthétiques de démonstration et de test
├── docs/                   # Documentation technique et d'exploitation (adr/, benchmarks/, deploiement/, recette/, templates/, verite_terrain/)
├── .github/workflows/      # Pipelines GitHub Actions
├── Dockerfile, docker-compose.yml, docker-compose.prod.yml
├── pyproject.toml, requirements*.txt
├── .env.example, .env.production.example
├── CHANGELOG.md, DEPLOYMENT.md, SECURITY.md, GUIDE_DEMARRAGE_LOCAL.md, PRODUCT.md, DESIGN.md
└── SEAMTECH Search.cmd     # Lanceur Windows
```

## Pièces jointes : une seule description par fichier (décision revue 21/09, RG12)

Un fichier déposé est décrit **UNE FOIS**, dans `documents` (catalogue du crawler) :
`role` = `croquis` / `photo` / `plan` / `piece_jointe` (défaut du dépôt), `content` = métadonnées
seulement (« pièce jointe (…) de la fiche X — non analysée »), `extraction_status='metadata'`,
`path_key = os.path.normcase(chemin résolu)` — la MÊME clé que le crawler, donc un futur passage
réconcilie la ligne au lieu de la dupliquer. `fiche_piece_jointe` (migration 011 : colonne
`id_document`) est la table de LIEN fiche ↔ document, avec chemin/rôle/empreinte pour la
traçabilité du lien. Conséquence : la recherche plein-texte (lot E) trouve les croquis par leur
nom et par le code de leur fiche (testé dans `tests/test_pieces_jointes_documents.py`).

## Deux dossiers, la même fiche (décision revue 21/09)

Déposer un second dossier portant une fiche du même code REMPLACE la fiche (RG11, uniquement si
`a_valider` ; une fiche `valide` est intouchable). Le remplacement est fait **SUR PLACE** :
`id_fiche` est conservé, seules les données d'extraction sont rafraîchies
(`_TABLES_FILLES_RAFRAICHIES` dans `fiches/persistance.py`) ; `fiche_piece_jointe`, `fiche_lien`
et `fiche_validation` survivent — le lien du premier dossier n'est jamais cassé, et
`lot_dossier.id_fiche` ne devient jamais orphelin. Test figé : `TestDeuxDossiersMemeFiche`.
