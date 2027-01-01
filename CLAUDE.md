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
