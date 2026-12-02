# Déploiement sur Render — configuration du serveur et limites de portée

Cette note corrige le blocage de démarrage observé dans les journaux Render : le processus écoutait sur `127.0.0.1:8000`, inaccessible au proxy de Render. `AppConfig.load()` prend maintenant en charge le `PORT` fourni par la plateforme et, en l'absence de `SEAMTECH_HOST`, choisit `0.0.0.0`. `SEAMTECH_HOST` et `SEAMTECH_PORT` explicites restent prioritaires.

## Service web

Créer un service Render de type **Web Service**, lié au dépôt et à la branche/au commit réellement souhaités, avec l'environnement **Docker** et la racine du dépôt. La commande du `Dockerfile` démarre l'API. Render fournit `PORT` au processus; ne fixez pas `SEAMTECH_PORT` à `8000` dans l'environnement Render. Les déploiements antérieurs à cette correction n'en bénéficient pas : redéployer le commit qui contient le changement.

Variables d'environnement à configurer dans Render (valeurs secrètes dans le gestionnaire Render, jamais dans Git) :

- `SEAMTECH_PRODUCTION=true`
- `SEAMTECH_HOST=0.0.0.0`
- `SEAMTECH_ALLOWED_HOSTS=<nom-public-du-service>,<domaine-personnalisé>` (sans schéma ni chemin)
- `SEAMTECH_ALLOW_NETWORK_ACCESS=true`
- `SEAMTECH_BEHIND_TLS_PROXY=true`
- `SEAMTECH_AUTH_TOKEN=<secret-long-aleatoire>`
- `SEAMTECH_DATABASE_URL=<URL-PostgreSQL-Render>` — indispensable pour les tables de fiches et les migrations PostgreSQL. Ne pas utiliser SQLite pour prétendre disposer de l'application métier complète.
- `SEAMTECH_REDIS_URL=<URL-privée-de-la-valeur-Redis-compatible>` — ne pas conserver `redis:6379`, nom uniquement valable dans le réseau Compose local.
- `SEAMTECH_STORAGE_BACKEND=s3`, `SEAMTECH_S3_ENDPOINT_URL`, `SEAMTECH_S3_BUCKET`, `SEAMTECH_S3_REGION`, `SEAMTECH_S3_ACCESS_KEY`, `SEAMTECH_S3_SECRET_KEY` — stockage durable des documents; utiliser un service S3/R2 compatible correctement configuré.
- `SEAMTECH_ROOT_PATHS=/app/data` ou les chemins réellement montés. Les disques locaux Render ne remplacent pas un corpus partagé/durable et ne doivent pas contenir la seule copie des documents.

Utiliser une base PostgreSQL qui permet les extensions requises `unaccent` et `pg_trgm`; vérifier les droits/présence avec `python scripts/provisionner_extensions.py --appliquer` avant d'ouvrir le service. Le service de base doit être joignable depuis le service web avec son URL privée. Configurer également les paramètres d'authentification et de session de l'installation conformément à `docker-compose.prod.yml` et `deploy/.env.production.example`.

## Ce que ce changement ne déploie pas

Le `docker-compose.prod.yml` est la topologie de production complète : PostgreSQL, Redis, provisionnement des extensions, API, workers, ordonnanceur, frontend et stockage objet externe. Render ne démarre pas automatiquement cette topologie à partir du Dockerfile. Déployer seulement le Web Service peut donner un port détecté sans fournir les fonctions dépendant des workers, de Redis, du stockage objet ou du corpus. Chaque processus de fond requis doit être configuré comme service Render séparé avec la même image, les mêmes variables et une commande de rôle appropriée; configurer la persistance, les sauvegardes indépendantes et les dépendances selon le déploiement retenu.

## Vérification après déploiement

Ne considérer le déploiement valide qu'après vérification de ces éléments dans le nouveau SHA effectivement déployé :

1. les journaux indiquent une écoute publique sur `0.0.0.0:<PORT>` et Render détecte le port;
2. `/live` répond, puis `/health` ne signale pas de dégradation des dépendances requises;
3. les journaux de migration montrent le backend PostgreSQL et aucune migration métier ignorée en mode SQLite;
4. les opérations de recherche et de dépôt de documents fonctionnent avec PostgreSQL, Redis et le stockage objet configurés;
5. les tâches de fond, une restauration de sauvegarde et la disponibilité du corpus sont vérifiées séparément.

Le changement de configuration et les tests locaux ne constituent pas une preuve de déploiement Render réussi. Les journaux précédemment fournis concernaient le SHA `64d96bcc329f965ca85a3877daae9f7a8c004216` sur `main`; vérifier le SHA affiché par Render avant toute conclusion.
