# Okaeri

Tableau de bord domotique relié à Home Assistant, en TypeScript de bout en bout : Node.js et Hono côté serveur, React et Shanty-ui côté écran.

Cette version remplacera [okaeri-laravel](https://github.com/gclems/okaeri-laravel).

## Développement

Il faut Node 26.15.1 (voir `.node-version`).

```sh
npm ci
npm run dev:server   # le serveur, sur http://localhost:3000
npm run dev:web      # la page, sur http://localhost:5173
npm run check        # lint, types et tests
```

Les variables se règlent dans un fichier `.env`, sur le modèle de `.env.example`. `HOME_ASSISTANT_URL` et `HOME_ASSISTANT_TOKEN` sont obligatoires : sans elles, le serveur refuse de démarrer.

Trois variables facultatives servent aux phases du soleil, demandées à [MET Norway](https://api.met.no/) :

| Variable                | Par défaut          | Rôle                                                  |
| ----------------------- | ------------------- | ----------------------------------------------------- |
| `LATITUDE`, `LONGITUDE` | `48.8566`, `2.3522` | Position, en degrés. MET Norway en reçoit 4 décimales |
| `MET_NO_USER_AGENT`     | `Okaeri/<version>`  | MET Norway demande d'y mettre un moyen de contact     |

Sans contact, MET Norway peut refuser les demandes. En mettre un, comme `Okaeri/1.0 https://okaeri.example.org`, seulement dans le `.env` et jamais dans ce dépôt, qui est public.

Deux autres, facultatives mais inséparables, servent à la carte Réseau. Sans elles, la carte dit que UniFi n'est pas configuré :

| Variable        | Rôle                                                                    |
| --------------- | ----------------------------------------------------------------------- |
| `UNIFY_URL`     | Adresse de la console UniFi, avec `https://` et un port s'il en faut un |
| `UNIFY_API_KEY` | Clé d'API, créée dans UniFi Network. Elle reste dans le `.env`          |

Ce sont les mêmes noms que dans la version Laravel. Une adresse invalide, ou une seule des deux variables, n'empêche pas Okaeri de démarrer : la raison est dans les logs. `http://` est accepté, mais la clé circule alors en clair, et Okaeri ne suit pas une redirection vers `https://` : préférer `https://`.

La même carte affiche un QR code pour rejoindre le Wi-Fi : toute personne qui peut ouvrir Okaeri peut le lire.

## Déploiement

Chaque fusion sur `main` publie `ghcr.io/gclems/okaeri-hono`. Le déploiement sur `homeserver` ne part que si la variable de dépôt `DEPLOY_ENABLED` vaut `true`. Il demande les secrets `TS_OAUTH_CLIENT_ID`, `TS_AUDIENCE` et `SSH_PRIVATE_KEY`, et le service ci-dessous dans `~/Projects/homeserver/compose.yaml`. L'image reste privée : le Raspberry Pi reçoit un accès temporaire à chaque déploiement. La dernière version déployée avec succès y porte aussi l'étiquette `latest` : `docker compose up -d okaeri-hono` la relance sans accès au registre.

```yaml
services:
  okaeri-hono:
    image: ${OKAERI_HONO_IMAGE:-ghcr.io/gclems/okaeri-hono:latest}
    container_name: okaeri-hono
    restart: unless-stopped
    init: true
    ports:
      - "3000:3000" # changer le premier nombre si le port est pris
    environment:
      HOME_ASSISTANT_URL: homeassistant.example:8123 # sans ws:// ni chemin
      HOME_ASSISTANT_SCHEME: wss # ou ws
      HOME_ASSISTANT_TOKEN: ${HOME_ASSISTANT_TOKEN} # dans le .env voisin
      LATITUDE: ${LATITUDE:-} # facultatif, comme les deux suivantes
      LONGITUDE: ${LONGITUDE:-}
      MET_NO_USER_AGENT: ${MET_NO_USER_AGENT:-}
      UNIFY_URL: ${UNIFY_URL:-} # facultatif, avec la suivante
      UNIFY_API_KEY: ${UNIFY_API_KEY:-}
      # OKAERI_ALLOWED_HOSTS: okaeri.example.org # seulement pour un nom public
    # networks: [reseau-de-home-assistant] # si son adresse est un nom Docker
    volumes:
      - okaeri-hono-data:/data

volumes:
  okaeri-hono-data:
```

Si l'adresse de Home Assistant est un nom Docker, le service doit partager son réseau : ajouter la ligne `networks:`, et déclarer ce réseau au premier niveau du fichier, avec `external: true` s'il vient d'ailleurs. Les variables peuvent aussi venir d'un fichier, avec `env_file`.

Okaeri répond à une adresse IP, à `localhost`, à un nom sans point, et aux noms en `.ts.net`, `.local`, `.lan`, `.home.arpa` ou `.internal`. Tout autre nom reçoit une erreur `421`. Pour en autoriser un, l'ajouter à `OKAERI_ALLOWED_HOSTS`, sans `https://` ni port ; les noms se séparent par des virgules.

`/healthz` indique si Home Assistant est connecté, et le nombre de pièces, d'appareils et d'entités chargés.

## Capturer la maison pour les tests

Cette commande lit Home Assistant, sans rien modifier, et écrit un fichier anonymisé :

```sh
docker exec okaeri-hono node server/home-assistant/capture.ts > capture.json
```

Le fichier décrit les appareils qu'Okaeri reconnaît et les aides `input_*`. Les noms, identifiants, positions et textes libres sont remplacés.

**Ce fichier reste privé.** Il contient encore l'état de la serrure, la présence de la voiture à la maison, les aides activées ou non et les vraies mesures, comme le kilométrage ou les index du compteur. Or ce dépôt est public : le relire, l'envoyer seulement en privé et ne jamais le committer. Git ignore les fichiers `capture*.json`.
