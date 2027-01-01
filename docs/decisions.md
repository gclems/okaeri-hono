# Registre des décisions

Validé par Gclems le 1er janvier 2027. Ce registre fait foi : en cas d'écart avec le code ou un autre document, c'est lui qui a raison.

**Changer une décision** demande l'accord de Gclems, puis une pull request dédiée. Elle modifie la ligne ici, ajoute une entrée à l'historique et adapte le garde-fou.

La colonne « Actif » dit quand le garde-fou existe réellement. Les étapes sont celles du [plan de développement](https://claude.ai/artifact/P5ZZCfo8okgTNkR4eaLStR).

## Structure

| N°  | Décision                                                                                                                                                                 | Raison                                                                      | Garde-fou                                       | Actif   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| F1  | Un seul processus Node, un seul conteneur                                                                                                                                | Une seule connexion à Home Assistant et un seul état                        | Relecture                                       | Oui     |
| F5  | Un type d'appareil, un fichier : reconnaissance, affichage, journal                                                                                                      | Ajouter un appareil ne touche qu'un endroit                                 | Test sur la liste des appareils                 | Étape 3 |
| F6  | Trois dossiers, `server`, `shared` et `web`. `shared` ne dépend que de Zod, `web` n'importe rien de `server`                                                             | Le front et le serveur évoluent séparément                                  | Biome et `tests/architecture`                   | Oui     |
| F7  | Hono seulement dans `server/http` ; `home-assistant-js-websocket` seulement dans `server/home-assistant` ; SQL seulement dans `server/db`, `journal`, `weather` et `sun` | Chaque bibliothèque reste remplaçable                                       | Biome et `tests/architecture`                   | Oui     |
| F8  | `server/home` est pur : ni réseau, ni SQL, ni fichier. Il n'importe que `home` et `shared`                                                                               | Les règles métier se testent sans rien simuler                              | Biome et `tests/architecture`                   | Oui     |
| F12 | Node exécute le TypeScript du serveur sans compilation. Versions de dépendances exactes                                                                                  | Pas d'étape de construction côté serveur, pas de mise à jour subie          | `erasableSyntaxOnly` et test sur `package.json` | Oui     |
| T1  | Les appels du front sont décrits dans `shared/api.ts`. Pas de client typé Hono                                                                                           | Le front ne dépend pas du serveur, et changer de framework ne le touche pas | Biome                                           | Oui     |

## État et flux

| N°  | Décision                                                                               | Raison                                                   | Garde-fou                               | Actif   |
| --- | -------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------- | ------- |
| F2  | Home Assistant est la source de vérité ; l'état courant vit en mémoire                 | Home Assistant le renvoie en entier à chaque connexion   | Test de redémarrage sans base           | Oui     |
| F3  | Identifiants de Home Assistant partout                                                 | Pas de table de correspondance                           | Types partagés                          | Étape 3 |
| F4  | Flux SSE à sens unique, instantané complet à chaque connexion                          | Un écran ne garde jamais un état ancien                  | Test de coupure et de reprise           | Étape 3 |
| F13 | Le serveur répond avant que Home Assistant soit joignable, et ferme les flux à l'arrêt | Un écran peut afficher la coupure ; l'arrêt reste rapide | Test de démarrage et d'arrêt            | Étape 3 |
| F14 | Dates calculées en `Europe/Paris`                                                      | En UTC, « aujourd'hui » est faux autour de minuit        | Tests à minuit et au changement d'heure | Étape 6 |
| C5  | `home` reçoit les prévisions météo comme une donnée d'entrée                           | Ce ne sont pas des entités Home Assistant                | Types et test de la météo               | Étape 6 |
| C6  | Un appareil en erreur est signalé dans les logs et omis                                | Il ne doit pas bloquer les autres cartes                 | Test avec un appareil incomplet         | Étape 3 |
| C8  | Une valeur indisponible vaut `null`, affichée « – », sans alerte                       | `0` ferait croire à une batterie vide                    | Test par appareil                       | Étape 3 |
| T3  | Les aides `input_*` restent côté serveur                                               | Aucune carte ne les lit                                  | Type de l'instantané                    | Étape 3 |

## Commandes et sécurité

| N°  | Décision                                                                                                                                                                                        | Raison                                                   | Garde-fou                                             | Actif   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------- | ------- |
| F9  | La serrure se verrouille, et rien d'autre : ni `unlock`, ni `open`                                                                                                                              | Okaeri n'a pas d'authentification                        | Recherche dans le code                                | Oui     |
| F9  | Même décision, vue depuis les routes                                                                                                                                                            | Idem                                                     | Test de toutes les routes avec un faux Home Assistant | Étape 4 |
| F10 | Une commande n'est ni rejouée ni envoyée en retard. Le mode `suspend` de la bibliothèque est interdit                                                                                           | Une serrure ne doit pas bouger dix minutes après l'appui | Test avec un faux Home Assistant                      | Étape 4 |
| C1  | Protection CSRF sur `/api`                                                                                                                                                                      | Un autre site ne doit pas pouvoir commander la maison    | Test d'une requête venue d'un autre site              | Étape 4 |
| C2  | Les scripts de pièce passent par une file, un par un. Elle est vidée à la coupure, abandonne une demande après 10 secondes, et garde la dernière demande par pièce. La serrure n'y passe jamais | Home Assistant refuse deux exécutions simultanées        | Test de la file                                       | Étape 4 |
| C3  | `202` accepté, `422` invalide, `502` refusé, `503` coupé, `504` non confirmé                                                                                                                    | Un `504` ne veut pas dire que l'action a échoué          | Test de chaque cas                                    | Étape 4 |
| A1  | Pas d'authentification tant que l'accès reste limité au réseau local et à Tailscale                                                                                                             | Usage personnel                                          | Relecture                                             | Oui     |

## Données

| N°  | Décision                                                                                                              | Raison                                                        | Garde-fou                     | Actif   |
| --- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------- | ------- |
| F11 | Trois tables : `journal_events`, `hourly_forecasts`, `sun_phases`. `better-sqlite3`, Drizzle, migrations au démarrage | Le reste est redonné par Home Assistant                       | Test sur la liste des tables  | Étape 6 |
| C4  | Le journal suit les mêmes entités que Laravel pour chaque appareil reconnu, niveau de batterie compris                | Parité                                                        | Cas Pest repris               | Étape 7 |
| C7  | Les écrans d'abord, le journal ensuite. Une erreur d'écriture n'arrête pas le direct                                  | Un disque plein ne doit pas figer l'affichage                 | Test avec une base en erreur  | Étape 7 |
| T2  | Le journal ne suit que les appareils reconnus                                                                         | Rien n'y entre par hasard                                     | Test avec un appareil inconnu | Étape 7 |
| A2  | Les affectations d'entités de Laravel ne sont pas reprises                                                            | Leur formulaire ne fonctionne plus et aucune carte ne les lit | Relecture                     | Oui     |

## Non figé

L'organisation interne d'une carte, le style, les noms de composants et le choix des bibliothèques d'affichage.

## Historique

| Date             | Changement                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| 1er janvier 2027 | Registre initial, issu de la [revue de l'architecture](https://claude.ai/artifact/49vF71LsU5LUUuUYNM71pC) |
