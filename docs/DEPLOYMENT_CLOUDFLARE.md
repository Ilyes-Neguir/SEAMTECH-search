# SEAMTECH Search — déploiement derrière Cloudflare (internet public)

Ce document décrit l’utilisation de Cloudflare Tunnel comme façade TLS devant
la stack de production Docker Compose. La composition de référence est
`docker-compose.prod.yml` et son runbook canonique est `DEPLOYMENT.md` : elle
comprend PostgreSQL, Redis, API, worker, sauvegarde et frontend, avec des
stockages S3 externes indépendants. N’utilise pas la stack locale MinIO du
`docker-compose.yml` pour une production exposée.

> Le backend (FastAPI + PostgreSQL + Redis + worker) ne peut pas tourner sur
> Cloudflare Workers (Python, système de fichiers persistant, base
> relationnelle). Cloudflare est donc la **façade** ; la charge reste sur
> l'hôte conteneur.

## Architecture

```
Navigateur ──HTTPS──► Cloudflare (DNS, TLS, WAF, CDN)
                          │  Cloudflare Tunnel (sortant, aucun port ouvert)
                          ▼
                   Hôte conteneur (docker-compose.prod.yml)
                          ├─ frontend (Next.js, 127.0.0.1:3000 via tunnel)
                          ├─ web      (FastAPI, réseau privé Compose)
                          ├─ worker   (file durable)
                          ├─ postgres (pgvector, réseau privé Compose)
                          ├─ redis    (AOF + volume nommé, réseau privé)
                          ├─ sauvegarde (vers stockage indépendant)
                          └─ S3 externe (documents + sauvegardes distincts)
```

Seul le **frontend** est exposé (via le Tunnel). Le navigateur ne parle
jamais directement au backend : les routes `/api/*` de Next.js proxifient
vers FastAPI côté serveur avec le jeton de service, qui n'atteint jamais le
navigateur. Aucun CORS n'est requis.

## Pourquoi Cloudflare Tunnel (et pas un port public)

`cloudflared` ouvre une connexion **sortante** vers Cloudflare et y publie
le service local. Avantages pour cette application :

- **aucun port ouvert** sur l'hôte (les ports restent sur `127.0.0.1`, comme
  la composition les lie par défaut) ;
- pas d'adresse IP publique à protéger ;
- le TLS est terminé chez Cloudflare, l'origine reste en clair **en local
  uniquement** — exactement le modèle `SEAMTECH_BEHIND_TLS_PROXY=true` que
  l'application exige pour l'authentification par jeton sur hôte non-local.

> ⚠️ **Réserve de sécurité (revue externe 2026-11-20)** : le frontend fait
> confiance à l'en-tête `cf-connecting-ip` pour identifier le client
> (`clientIdentifier` dans `frontend/lib/auth.ts`), ce qui fonde le
> verrouillage des tentatives de connexion. C'est sûr **uniquement** si le
> frontend n'est joignable que par le tunnel Cloudflare : si un port est
> exposé en direct sur internet, un attaquant peut forger cet en-tête à
> chaque essai et contourner le verrou. **Ne jamais exposer le port du
> frontend en direct — tunnel seul.**

## Prérequis

- Un hôte (VPS ou machine) avec Docker et Docker Compose, capable de faire
  tourner les six services de production (hors tâche ponctuelle de provisionnement).
- Un domaine dont le DNS est chez Cloudflare.
- `cloudflared` installé sur l'hôte (ou en conteneur).

## 1. Démarrer la composition de production

Suivre d’abord le runbook racine `DEPLOYMENT.md` : remplir
`deploy/.env.production`, préparer les bind mounts, et provisionner séparément
les identités restreintes des deux stockages S3 externes. Puis démarrer la
composition de production :

```bash
docker compose --env-file deploy/.env.production -f docker-compose.prod.yml up -d --build
docker compose --env-file deploy/.env.production -f docker-compose.prod.yml ps
# postgres, redis, web, worker, sauvegarde et frontend doivent être healthy;
# provisionner-extensions doit se terminer avec succès.
```

## 2. Variables d'environnement de production

Dans `deploy/.env.production`, renseigner les valeurs de la section 2 du runbook racine `DEPLOYMENT.md` et conserver les paramètres suivants :

| Variable | Valeur | Pourquoi |
|---|---|---|
| `SEAMTECH_BEHIND_TLS_PROXY` | `true` | L'auth par jeton sur hôte non-local l'exige (garde de démarrage). |
| `SEAMTECH_ALLOW_NETWORK_ACCESS` | `true` (fixé par `docker-compose.prod.yml`) | Active l’écoute réseau de l’API sur le réseau privé Compose; ne pas ajouter une valeur distincte au fichier d’environnement. |
| `SEAMTECH_ALLOWED_HOSTS` | `app.example.com,web` | Domaine public et nom DNS interne Compose utilisé par le frontend pour joindre l’API. Remplacer le domaine par le vrai domaine, garder `web`. |
| `SEAMTECH_AUTH_TOKEN` | secret long et unique | Protège l'API. |
| `SEAMTECH_SESSION_SECRET` | secret long et unique | Signe les cookies de session. |

> `SEAMTECH_ALLOWED_HOSTS` : liste séparée par des virgules contenant le domaine
> public **et** `web`, nom DNS interne que FastAPI reçoit des appels frontend.
> Le loopback reste accepté pour les sondes locales. En production la variable
> est obligatoire; omettre `web` ferait échouer les appels frontend/API soumis au
> contrôle `TrustedHostMiddleware`.

## 3. Exposer le frontend via Cloudflare Tunnel

```bash
# Authentification et création du tunnel (une fois)
cloudflared tunnel login
cloudflared tunnel create seamtech

# Configuration : publier le frontend local
cat > ~/.cloudflared/config.yml <<'YAML'
tunnel: seamtech
credentials-file: ~/.cloudflared/<id>.json

ingress:
  - hostname: app.example.com
    service: http://127.0.0.1:3000
  - service: http_status:404
YAML

# Enregistrement DNS (crée le CNAME chez Cloudflare)
cloudflared tunnel route dns seamtech app.example.com

# Démarrage (à mettre en service persistant : systemd, Docker, etc.)
cloudflared tunnel run seamtech
```

Le port du frontend est celui publié par `docker-compose.prod.yml` (`frontend`).
Dans `deploy/.env.production`, garder `SEAMTECH_WEB_BIND=127.0.0.1` pour que seul
le tunnel local puisse joindre le port hôte 3000. Le backend (`web`, 8000) n'est
**pas** publié : il n'est joignable que depuis le réseau Docker et le frontend.

## 4. WAF Cloudflare (recommandé)

Dans le tableau de bord Cloudflare, pour la zone du domaine :

- **Managed Ruleset** : activer le *Cloudflare Managed Ruleset* et le
  *Cloudflare OWASP Core Ruleset* (mode *Block* ou *Challenge* selon le
  trafic légitime).
- **Rate limiting** : une règle sur `/api/*` (ex. 600 requêtes / minute / IP)
  en complément du limiteur applicatif déjà en place côté API.
- **Bot Fight Mode** : activé (gratuit) pour les bots triviaux.

L'application pose déjà ses propres protections (limiteur de débit Redis,
en-têtes de sécurité, HSTS) : le WAF est une couche supplémentaire, pas un
substitut.

## 5. Vérification

```bash
# L'application répond en HTTPS avec les en-têtes de sécurité
curl -sI https://app.example.com/ | grep -iE "strict-transport|content-security|x-frame"

# Le backend refuse sans jeton (401) et ne révèle rien
curl -s https://app.example.com/api/...   # via le front, jamais en direct

# Un hôte non déclaré est rejeté (validation d'hôte)
curl -s -H "Host: evil.example.com" https://app.example.com/ -o /dev/null -w '%{http_code}\n'
```

## 6. Sauvegarde et reprise

Le service `sauvegarde` planifie la sauvegarde (base + fichiers + objets)
vers l’identité et le bucket de sauvegarde indépendants configurés dans
`deploy/.env.production`. La procédure de récupération, la preuve de restauration
et les contrôles d’exploitation restent ceux du runbook racine `DEPLOYMENT.md`.

## 7. Mises à jour

Suivre la procédure de mise à jour et de retour arrière du runbook racine
`DEPLOYMENT.md`; les images de production Compose sont reconstruites depuis les
sources du checkout et ne doivent pas être remplacées par un `docker compose pull`
non contrôlé. Les volumes `postgres-data` et `redis-data` survivent à la
recréation des conteneurs; `data/` et `logs/` sont des bind mounts locaux. Ne pas
utiliser `docker compose down -v` comme méthode de mise à jour.

## Notes et limites

- **Stockage objet** : la composition de production exige deux destinations S3
  compatibles indépendantes (documents et sauvegardes); MinIO local n'est pas
  inclus dans cette pile.
- **Confidentialité — blocage distinct** : ce guide ne résout pas les risques
  concernant des documents clients déjà suivis dans l'historique public du dépôt.
  Voir `docs/RAPPORT_RISQUES_DEPLOIEMENT.md`; ne pas déclarer la mise en production
  prête tant que ce point reste ouvert.
- Si l'hôte conteneur est derrière un NAT sans IP publique, Cloudflare
  Tunnel est la seule voie requise (connexion sortante uniquement).
