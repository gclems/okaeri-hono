# Okaeri

Tableau de bord domotique mono-utilisateur, relié à Home Assistant, hébergé sur un Raspberry Pi 5 avec Docker.

Avant de coder, lire [docs/architecture.md](docs/architecture.md). Les décisions figées (F1, T1…) sont dans [docs/decisions.md](docs/decisions.md).

## Règle contre la dérive

- Ne jamais contourner une décision figée, même « provisoirement ». Si une tâche semble l'exiger, s'arrêter, expliquer pourquoi et demander l'accord de Gclems **avant** d'écrire le code.
- Une décision se change dans une pull request dédiée, qui modifie d'abord `docs/decisions.md`.
- Ne pas affaiblir `biome.json`, `tsconfig.json`, `tests/architecture/` ou la CI pour faire passer du code. Pas de `biome-ignore` sur une règle d'import.
- Ne pas ajouter de dépendance, de table, de processus ou de dossier de premier niveau sans accord.

## Invariants

- **Serrure :** Okaeri verrouille, et rien d'autre. Aucun appel `unlock` ni `open`, même dans un script ou un test manuel.
- **Commandes :** jamais rejouées, jamais envoyées en retard. Home Assistant coupé : `503`.
- **État :** Home Assistant est la source de vérité. L'état courant vit en mémoire, pas en base.
- **Identifiants :** ceux de Home Assistant, partout.
- **Valeur indisponible :** `null`, jamais `0`.
- **Dates :** calculées en `Europe/Paris`.
- **Isolation :** un appareil, UniFi, MET Norway ou le journal en erreur n'arrête pas le reste.

## Où mettre le code

| Besoin                    | Emplacement                                                               |
| ------------------------- | ------------------------------------------------------------------------- |
| Nouveau type d'appareil   | un fichier dans `server/home/devices/`, son type dans `shared/devices.ts` |
| Nouvel appel du front     | `shared/api.ts`, puis `server/http/`                                      |
| Nouveau message en direct | `shared/live-messages.ts`                                                 |
| Nouvelle carte            | `web/features/<sujet>/`                                                   |

## Conventions

- Code, noms et commits en anglais (`feat:`, `fix:`, `style:`…). Interface et documentation en français.
- Imports avec l'extension `.ts`, et `#shared/…` pour `shared`.
- Syntaxe TypeScript effaçable seulement : pas d'`enum`, de `namespace` ni de propriété déclarée dans un constructeur.
- Versions exactes dans `package.json`.

## Commandes

- `npm run check` : lint, types et tests. À lancer avant chaque commit.
- `npm run format` : corrige la mise en forme.

## Workflow de développement

Obligatoire pour toute modification de code. Gclems demande explicitement l'utilisation de sous-agents, ainsi que la création et la fusion des pull requests, selon ces étapes.

La session principale orchestre et ne code pas elle-même. Un sous-agent, lui, fait seulement le rôle qu'on lui a confié et ne délègue pas.

1. Créer une branche depuis `main` à jour.
2. Lancer un agent « développeur » : il lit les conventions du projet, écrit le code et les tests, passe les vérifications ci-dessous, committe, pousse et crée la pull request si elle n'existe pas.
3. Lancer un agent « reviewer », qui ne modifie jamais le code : il relit la pull request selon `docs/architecture.md`, `docs/decisions.md` et les invariants ci-dessus. Il contrôle aussi les bugs, la sécurité et les tests, puis publie un seul commentaire par tour : `CHANGEMENTS DEMANDÉS` (fichier:ligne, problème, correction) ou `APPROUVÉ` (SHA relu).
4. Transmettre les retours au développeur, puis revenir en 3. Après 5 tours sans accord, s'arrêter et demander à Gclems d'arbitrer.
5. Une fois le dernier commit approuvé et la CI verte, fusionner ce commit précis : `gh api -X PUT repos/gclems/okaeri-hono/pulls/<numéro>/merge -f merge_method=squash -f sha=<SHA approuvé>`.

Si GitHub refuse la fusion, ne pas contourner la protection de `main` : prévenir Gclems. Si `gh pr` est refusé (sessions cloud), passer par `gh api`.

**Vérifications :** `npm run check`.

**Après la fusion :** la CI publie l'image, et la déploie si `DEPLOY_ENABLED` vaut `true`.
