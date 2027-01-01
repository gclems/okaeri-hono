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

Les variables se règlent dans un fichier `.env`, sur le modèle de `.env.example`.

## Déploiement

Chaque fusion sur `main` publie `ghcr.io/gclems/okaeri-hono`. Le déploiement sur `homeserver` ne part que si la variable de dépôt `DEPLOY_ENABLED` vaut `true`. Il demande les secrets `TS_OAUTH_CLIENT_ID`, `TS_AUDIENCE` et `SSH_PRIVATE_KEY`, et le service ci-dessous dans `~/Projects/homeserver/compose.yaml`. L'image reste privée : le Raspberry Pi reçoit un accès temporaire à chaque déploiement.

```yaml
services:
  okaeri-hono:
    image: ${OKAERI_HONO_IMAGE:-ghcr.io/gclems/okaeri-hono:latest}
    container_name: okaeri-hono
    restart: unless-stopped
    init: true
    ports:
      - "3000:3000" # changer le premier nombre si le port est pris
    volumes:
      - okaeri-hono-data:/data

volumes:
  okaeri-hono-data:
```
