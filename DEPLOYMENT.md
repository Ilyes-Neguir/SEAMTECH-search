# Déploiement — options et recommandation

> Prix relevés le 2026-12-08 sur les pages tarifaires des fournisseurs (hors taxes, à revérifier avant commande). Pas de déploiement effectué par ce document : c'est une aide à la décision.

## Ce qu'il faut héberger

La topologie de production (`docker-compose.prod.yml`) comporte six pièces : **frontend** Next.js, **API** FastAPI, **worker** d'import, **PostgreSQL 16 + pgvector**, **Redis**, et un **stockage S3**. Plus une sauvegarde chiffrée vers un second stockage S3 indépendant. Les plafonds mémoire du fichier Compose totalisent environ 12 Go ; l'usage réel au repos est très inférieur, mais l'OCR et l'extraction sont gourmands en pointe.

Contraintes à respecter quel que soit le choix : connexion TLS, `SEAMTECH_ALLOWED_HOSTS` renseigné, jamais de port base de données ou Redis exposé, secrets hors Git. Le runbook pas à pas est dans [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Options comparées

| | A. VPS unique + Docker Compose | B. Render (services gérés) | C. Poste de l'atelier + tunnel |
|---|---|---|---|
| Principe | Un serveur Linux, `docker compose -f docker-compose.prod.yml up`, Caddy ou Cloudflare Tunnel devant | Un service par pièce (web, worker, frontend, Postgres, Key Value) | Le PC de l'atelier héberge la pile ; Cloudflare Tunnel pour l'accès distant |
| Coût mensuel | **≈ 20 à 40 €** (serveur 8 Go) + stockage S3 (≈ 0 à 5 €) | **≈ 150 $ et plus** (voir détail) | ≈ 0 € |
| Fidélité au dépôt | Totale : c'est la topologie testée | Partielle : il faut recréer chaque processus à la main ([`docs/DEPLOYMENT_RENDER.md`](docs/DEPLOYMENT_RENDER.md)) | Totale ([`docs/deploiement/poste-atelier.md`](docs/deploiement/poste-atelier.md)) |
| Effort pour demain | 2 à 3 h si DNS et secrets prêts | 4 h ou plus, plusieurs services à régler | 1 à 2 h |
| Risque principal | Vous administrez le serveur (mises à jour, sauvegardes) | Coût, et workers/Redis/S3 à configurer à part | PC éteint = service coupé ; pas de redondance |

### Détail des coûts

- **Hetzner Cloud** (UE) : le plan 8 Go le moins cher (CX33, ≈ 8,5 €/mois) était **indisponible à la commande** lors du dernier relevé ; le plan 8 Go commandable était le CPX32 à **≈ 35,5 €/mois** (4 vCPU, 160 Go). Plans 4 Go : CPX22 ≈ 19,5 €. Source : [Bitdoze, tarifs 2026](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/). La disponibilité change : à vérifier à la commande. Des hébergeurs français (OVHcloud, Scaleway) existent aussi ; leurs prix n'ont pas été relevés ici.
- **Render** ([tarifs](https://render.com/pricing.md)) : abonnement Pro 25 $ + web 2 Go 25 $ + worker 2 Go 25 $ + frontend 7 à 25 $ + Postgres 2 Go 40 $ (4 Go : 55 $) + Key Value 1 Go 20 $, soit **≈ 140 à 170 $/mois**, avant le stockage S3 et la bande passante.
- **Cloudflare R2** (stockage S3, sortie gratuite) : 0,0185 $/Go-mois, 10 Go gratuits ([tarifs](https://developers.cloudflare.com/r2/pricing)). Pour quelques dizaines de Go de fiches : moins de 2 $/mois. Le dépôt gère déjà R2 (voir [`docs/DEPLOYMENT_CLOUDFLARE.md`](docs/DEPLOYMENT_CLOUDFLARE.md)).

## Recommandation

**Option A : un VPS de 8 Go en Europe, Docker Compose de production, TLS par Caddy ou Cloudflare Tunnel, documents sur Cloudflare R2, sauvegardes chiffrées vers un second bucket.** C'est la seule option qui déploie exactement la topologie testée par la CI, pour environ un quart du coût de Render.

Si l'échéance de demain est trop serrée pour administrer un serveur, **l'option C** est acceptable comme démonstration, à condition de ne pas la présenter comme une production.

## Avant toute mise en ligne

1. Rendre le dépôt GitHub **privé** et **révoquer** tout jeton ayant figuré dans un document ou un historique.
2. Confirmer qu'aucun document client réel n'est dans l'historique Git (blocage de confidentialité noté dans [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)).
3. Générer des secrets neufs (`openssl rand -hex 32`) pour `SEAMTECH_AUTH_TOKEN`, `SEAMTECH_SESSION_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`.
4. Après déploiement : `/live` puis `/health` verts, un import de test, une validation, une recherche, une restauration de sauvegarde.

## Option A pas à pas (VPS + Docker Compose)

À faire sur un serveur Linux (Ubuntu 24.04 LTS) avec Docker Compose v2, un nom de domaine pointant vers son IP, et deux buckets S3 (documents, sauvegardes).

```bash
# 1. Récupérer le code (dépôt privé : clé de déploiement ou jeton en lecture seule)
git clone <URL-du-depot> seamtech && cd seamtech && git checkout v1.0.0   # ou main

# 2. Secrets : copier le modèle, le protéger, le remplir (valeurs aléatoires, jamais dans Git)
cp deploy/.env.production.example deploy/.env.production
chmod 600 deploy/.env.production
openssl rand -hex 32        # à utiliser pour chaque secret : AUTH_TOKEN, SESSION_SECRET, mots de passe
${EDITOR:-nano} deploy/.env.production   # renseigner SEAMTECH_ALLOWED_HOSTS=<votre-domaine>, S3, sauvegarde

# 3. Démarrer la pile de production (reconstruit PostgreSQL/Redis épinglés)
mkdir -p data logs
docker compose -f docker-compose.prod.yml --env-file deploy/.env.production up -d --build

# 4. Vérifier : tout doit être "healthy", puis /live et /health verts
docker compose -f docker-compose.prod.yml ps
```

5. **TLS** : placer Caddy (ou Cloudflare Tunnel) devant le frontend (port 3000 en loopback). Exemple Caddy, `/etc/caddy/Caddyfile` : `votre-domaine.fr { reverse_proxy 127.0.0.1:3000 }`. Voir [`docs/TLS.md`](docs/TLS.md).
6. **Premier compte administrateur**, import d'un dossier de test, validation, recherche, puis **test de restauration** d'une sauvegarde (voir le runbook).
7. **Pare-feu** : n'ouvrir que 80 et 443 (et SSH restreint). Jamais PostgreSQL, Redis, API.

Le détail (variables, sauvegardes, mises à jour, incidents) est dans [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) ; les erreurs courantes dans [`docs/verite_terrain/QUE_FAIRE_SI.md`](docs/verite_terrain/QUE_FAIRE_SI.md).
