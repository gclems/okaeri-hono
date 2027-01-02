# Architecture

Okaeri est un seul processus Node.js. Il garde l'état de la maison en mémoire et le pousse aux écrans. Home Assistant reste la source de vérité ; SQLite ne conserve que ce que Home Assistant ne redonne pas.

Les numéros entre parenthèses renvoient au [registre des décisions](decisions.md).

```text
Home Assistant ──états──▶ home ──changements──▶ http ──SSE──▶ écrans
       ▲                   │ ▲
       │                   │ └── prévisions (weather)
       │                   └───▶ journal ──▶ SQLite
       └──── commandes ◀── http ◀── POST /api ◀── écrans

unifi et sun alimentent directement le flux vers les écrans.
```

## Organisation du code

Le code est rangé par sujet métier (F6).

```text
server/
  main.ts               assemble les modules, démarre, arrête
  config.ts             variables d'environnement validées par Zod
  home-assistant/       connexion unique, registres, commandes
  home/
    home-state.ts       état courant et calcul des changements
    devices/            un fichier par type d'appareil
  journal/              fusion des événements, lecture, purge
  weather/              prévisions horaires et quotidiennes
  sun/                  client MET Norway
  unifi/                débit et accès Wi-Fi
  http/                 routes Hono et flux SSE
  db/                   schéma Drizzle et migrations
  lib/                  logs, nouveaux essais, horloge de Paris
shared/
  api.ts                appels du front : méthode, adresse, schéma
  paris-date.ts         jour et heure à Paris
  sun.ts                phases du soleil
  network.ts            débit du réseau
  devices.ts            types des appareils affichés
  live-messages.ts      messages du flux en direct
web/
  live/                 flux SSE, store Zustand, client d'appel
  features/             une carte ou un écran par dossier
  ui/                   composants sans métier
  styles/               thèmes jour et nuit
tests/
  architecture/         garde-fous du registre
```

Seul `main.ts` relie les modules, par de simples paramètres de fonction. Pas de conteneur d'injection ni de bus d'événements global. Zod valide ce qui entre : configuration, commandes, messages de Home Assistant. À l'intérieur, les types suffisent.

## Un appareil, un fichier

`defineDevice` réunit la reconnaissance, les entités lues, l'affichage et le journal (F5). Les entités sont nommées en tête du fichier, et `project` reçoit leurs valeurs sous ces noms. L'exemple montre la forme :

```ts
export const aqaraDoorLock = defineDevice({
	matches: (device) =>
		device.manufacturer === "Aqara" && device.model === "Aqara Smart Lock U200",

	// What is read: each name stands for one entity
	entities: {
		lock: byDomain("lock", only("changed_by")),
		mode: select("mode_de_fonctionnement"),
		battery: battery(),
		// Only for the journal
		actuator: binarySensor("actionneur"),
		lowBattery: binarySensor("batterie"),
	},

	// What the screens see
	project: (device, { lock, mode, battery }) => {
		if (!lock) return null;
		return {
			type: "door_lock",
			id: device.id,
			name: device.name,
			roomId: device.areaId,
			lock: {
				entityId: lock.entityId,
				status: toLockStatus(lock.value),
				changedBy: lock.attributes.changed_by ?? null,
			},
			isRemotelyControllable: mode !== "no_remote_lock_unlock",
			battery,
		};
	},

	// What the journal keeps, among the names above
	journal: ["lock", "mode", "battery", "actuator", "lowBattery"],
});
```

- Les lecteurs partagés (`byDomain`, `select`, `battery`…) sont dans `devices/readers.ts`. Chacun trouve une entité et dit quoi en garder.
- Un nom désigne une seule entité : `journal` liste ceux que le journal suit (C4). La valeur est toujours gardée. Les attributs gardés sont choisis par le lecteur de l'entité, avec `only` : l'unité d'une mesure, `changed_by` pour la serrure. Sans lui, aucun ne l'est.
- La recherche par suffixe gère le cas où Home Assistant ajoute `_2` à toutes les entités d'un appareil.
- Une valeur `unavailable` ou `unknown` devient `null` (C8).
- Une erreur dans la lecture ou dans `project` est signalée dans les logs et l'appareil est omis (C6).
- Les entités de Météo-France n'ont pas de début commun : l'alerte porte le numéro du département, les autres le nom de la ville. `anyPrefix` les cherche par leur seule fin.
- La météo reçoit en plus ses prévisions, fournies à `home` par `weather` (C5). C'est le troisième paramètre de `project`.

## Un état change

1. `home-assistant` signale les entités modifiées.
2. `home` recalcule l'appareil concerné et le compare à sa version précédente.
3. Si l'affichage change, le serveur pousse l'appareil à tous les écrans.
4. Le journal enregistre ensuite le changement si l'appareil le demande (C7), en fusionnant ceux de moins de 2 secondes.

## Le journal

`home` donne au journal l'état des entités suivies, après les écrans, et seulement quand toute la maison est chargée : une coupure n'est pas un événement. Le journal note l'état en mémoire, puis écrit tout ce qui attend dans une seule transaction, au plus 250 ms plus tard.

- Un événement n'est créé que si la valeur ou un attribut gardé change. `changes` liste ce qui diffère de l'événement précédent : `value`, puis les noms d'attributs.
- Un changement à moins de 2 secondes du dernier événement de la même entité le remplace. Si l'entité revient à son état d'avant, l'événement disparaît. Ce délai ne dépend pas de l'heure du Raspberry Pi.
- Au redémarrage ou à la reconnexion, l'état reçu est comparé au dernier événement connu. Un changement survenu entre-temps est enregistré à l'heure où il est constaté. Après un redémarrage, une entité inchangée depuis plus de 7 jours reçoit un nouvel événement : le précédent a été effacé, et rien ne permet de comparer.
- Si l'écriture échoue, l'erreur est dite une fois dans les logs, sans les valeurs, et les changements attendent en mémoire. Les essais s'espacent jusqu'à une minute. Au-delà de 2 000 changements en attente, seul le dernier état de chaque entité est gardé.
- À l'arrêt, ce qui attend est écrit avant de fermer la base.

Les événements de plus de 7 jours sont effacés au démarrage et chaque jour à 3 h, à Paris. La purge se méfie d'une heure fausse : elle suit l'ordre d'enregistrement, s'abstient si aucun événement n'est récent, et attend le lendemain si l'horloge vient d'être changée. Une horloge fausse de quelques jours au démarrage peut malgré tout effacer trop tôt.

`GET /api/journal` donne les événements du plus récent au plus ancien, avec les noms actuels de l'entité, de l'appareil et de la pièce. `limit` va de 1 à 100 (10 par défaut), et `before` reprend le `next` de la page précédente. Une demande invalide reçoit `422`. Après chaque écriture, les écrans reçoivent `journal.updated`, sans contenu. La carte « Historique » est prête mais masquée, comme dans Laravel : aucun écran ne lit donc le journal.

## Les prévisions et le soleil

`weather` demande les prévisions à Home Assistant dès que toute la maison est chargée, puis toutes les heures (par heure) et toutes les 6 heures (par jour). `get_forecasts` est un service, mais il ne fait que lire : il ne passe pas par les commandes, et aucune route n'y mène. Rien n'est demandé pendant une coupure.

`weather` donne à `home` des listes prêtes : les heures de minuit à la fin de demain, les jours à partir d'aujourd'hui, le minimum et le maximum du jour. À minuit à Paris, il les recalcule sans attendre la prochaine réponse (F14). Les prévisions par jour restent en mémoire : après un redémarrage, elles sont inconnues jusqu'à la réponse de Home Assistant.

`sun` garde les phases du soleil de 7 jours avant à 7 jours après. Il ne demande à MET Norway que les jours manquants, l'un après l'autre, au démarrage et chaque jour à 4 h. Après un refus (`403` ou `429`), il attend au moins une heure. Les coordonnées ne sont jamais écrites dans les logs. Aucune carte n'affiche encore ces phases.

## Le réseau

`unifi` lit le débit du routeur toutes les 2 secondes, une demande à la fois, et le pousse aux écrans. Sans `UNIFY_URL` ni `UNIFY_API_KEY`, il ne demande rien et la carte le dit. Si leur valeur est inutilisable, c'est pareil : Okaeri démarre et le signale une fois dans les logs, sans la valeur.

- Le premier site et le premier appareil sont lus, comme dans Laravel. Si cet appareil ne donne pas de débit, le premier qui en donne un le remplace, pour 10 minutes au plus. Les identifiants sont gardés en mémoire, et cherchés à nouveau si la console ne les connaît plus.
- Les 100 dernières mesures restent en mémoire, sans table (F11) : tous les écrans voient les mêmes moyennes. Après plus de 30 secondes sans mesure, elles repartent de zéro : une moyenne porte toujours sur une période sans trou.
- Après un échec, le dernier débit reste affiché et son âge augmente. Les essais s'espacent jusqu'à une minute, et chaque erreur est dite une fois dans les logs.
- Le serveur donne l'âge de la mesure, et non sa date : l'écran y ajoute le temps écoulé, sans se fier à son horloge.
- La console signe elle-même son certificat. Il est accepté sans vérification, mais seulement par `unifi-request.ts` : un test interdit cette exception ailleurs. Okaeri ne peut donc pas reconnaître un appareil du réseau local qui se ferait passer pour la console. Les redirections ne sont pas suivies, pour que la clé ne parte pas vers une autre adresse. Une adresse `http://` est acceptée, comme dans Laravel, mais la clé circule alors en clair.

Le nom et le mot de passe du Wi-Fi ne sont lus que sur demande. Ils ne sont ni gardés, ni écrits dans les logs, ni envoyés dans le flux. `GET /api/wifi/qr-code` les donne sous la forme d'une image SVG, dessinée par le serveur (`qr-code.ts`, seul à utiliser la bibliothèque `qr`) :

- La page affiche l'image sans connaître le texte. Comme Okaeri n'a pas d'authentification (A1), quiconque peut ouvrir Okaeri peut lire ce code.
- L'image n'est gardée nulle part (`no-store`), aucun autre site ne peut l'afficher, et elle n'exécute rien.
- Les demandes proches partagent une même lecture, et deux lectures commencent à au moins 2 secondes d'écart.
- Sans image, la réponse est `502` (refus ou console éteinte), `503` (UniFi non configuré, ou arrêt en cours) ou `504` (pas de réponse à temps).
- La carte ne demande le code que lorsqu'on l'affiche, et revient au débit après 2 minutes.
- Le logo occupe moins de place que dans Laravel : plus grand, il empêche de lire les codes longs.

## Un écran se connecte

Le premier message est toujours un instantané complet (F4).

```ts
type LiveMessage =
	| {
			type: "snapshot";
			buildId: string;
			home: HomeSnapshot;
			sun: SunPhase[];
			network: NetworkState;
	  }
	| { type: "device.updated"; device: Device }
	| { type: "device.removed"; deviceId: string }
	| { type: "rooms.updated"; rooms: Room[] }
	| { type: "network.updated"; network: NetworkState }
	| { type: "sun.updated"; phases: SunPhase[] }
	| { type: "journal.updated" }
	| { type: "home-assistant.status"; connected: boolean };
```

- Si `buildId` diffère de la version chargée, l'écran se recharge.
- Un signal toutes les 15 secondes, l'événement `heartbeat`, permet à l'écran de détecter une connexion morte.
- `connected` ne vaut `true` qu'une fois toute la maison chargée : un ancien état ne passe jamais pour l'état actuel.
- Un écran figé qui ne lit plus son flux est coupé au-delà d'un volume en attente fixé. Il reçoit un instantané en revenant.
- Le serveur répond même si Home Assistant est injoignable, et l'instantané le signale (F13).

## Un écran envoie une commande

Chaque appel est décrit une fois dans `shared/api.ts` (T1) :

```ts
export const api = {
	setRoomLights: {
		method: "POST",
		path: "/api/rooms/:id/lights",
		body: z.strictObject({ state: z.enum(["on", "off"]) }),
	},
} as const;
```

Un écran ne nomme qu'une pièce ou un appareil, jamais une entité ni un service. La route valide la demande, `home` vérifie que l'appareil existe et accepte la commande, puis elle part sur la connexion ouverte. Home Assistant ne répond qu'une fois l'action terminée.

| Réponse | Sens                                                                        |
| ------- | --------------------------------------------------------------------------- |
| `202`   | Accepté par Home Assistant. Le nouvel état arrive par le flux               |
| `422`   | Demande invalide, ou refusée par les règles d'Okaeri                        |
| `502`   | Refusé par Home Assistant                                                   |
| `503`   | Home Assistant coupé : rien n'est envoyé (F10)                              |
| `504`   | Aucune réponse en 10 secondes. Afficher « non confirmé », jamais « échoué » |

Le corps d'une erreur donne sa cause : `{ "error": "busy" }`.

Les scripts `synchronized_lights_toggle` passent par une file (C2) :

- Une demande qui attend plus de 10 secondes n'est pas envoyée : `504`, cause `busy`.
- Une demande remplacée par une plus récente pour la même pièce reçoit la réponse de celle-ci.
- Après un `504`, la file attend la fin réelle du script, au plus une minute : Home Assistant ignorerait le suivant.

« Tout éteindre » envoie une demande par pièce, les pièces allumées d'abord. Si les réponses diffèrent, le code est `504` et le corps liste les pièces en cause.

Si Home Assistant ne répond plus du tout, la connexion est coupée avec ce qui n'est pas encore parti (F10). Une connexion `wss` est seulement fermée : Node ne permet pas plus.

La protection CSRF couvre tout `/api` (C1). Chaque commande exige en plus du JSON, même vide : un autre site ne peut pas en envoyer sans autorisation. Aucune route ne déverrouille (F9).

Cette protection compare la page et l'API, qui ont la même adresse. Elle ne suffit donc pas contre un site qui ferait pointer son propre nom vers le Raspberry Pi (« DNS rebinding »). Toutes les routes vérifient en plus l'en-tête `Host` : adresse IP, nom sans point, suffixe privé (`.ts.net`, `.local`, `.lan`, `.home.arpa`, `.internal`) ou nom listé dans `OKAERI_ALLOWED_HOSTS`. Le reste reçoit `421`, et chaque nom refusé est écrit une fois dans les logs. `X-Forwarded-Host` est ignoré.

## Données

| Table              | Contenu                                         | Conservation                                                        |
| ------------------ | ----------------------------------------------- | ------------------------------------------------------------------- |
| `journal_events`   | Entité, valeur, attributs, clés modifiées, date | 7 jours                                                             |
| `hourly_forecasts` | Prévisions horaires                             | Depuis minuit, car Home Assistant ne redonne pas les heures passées |
| `sun_phases`       | Lever, coucher, midi et minuit solaires         | 7 jours avant et après                                              |

Les migrations s'appliquent au démarrage, avant d'accepter des connexions. Si l'une échoue, rien n'est modifié et le serveur ne démarre pas. Après un changement de `server/db/schema.ts`, `npm run db:generate` écrit la migration, à committer avec lui.

Les instants sont enregistrés en UTC, au format ISO, et les jours sous la forme `AAAA-MM-JJ`, à Paris. Le journal se lit par pages, et seulement quand sa carte est affichée. Il contient la position de la voiture et qui a ouvert la porte : ces valeurs ne sont jamais écrites dans les logs.

## Pannes

| Panne                         | Comportement                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| Home Assistant coupé          | Reconnexion automatique ; les écrans gardent le dernier état et affichent la coupure |
| UniFi ou MET Norway en erreur | Nouvel essai de plus en plus espacé ; le reste continue                              |
| Écriture en base impossible   | Erreur dans les logs ; le direct continue, et le journal reprend seul                |
| Erreur imprévue               | Arrêt, redémarrage par Docker, état rechargé depuis Home Assistant                   |

## Livraison

Une image `linux/arm64`, un conteneur non root, un volume pour SQLite. Seul le front est compilé. `/healthz` vérifie le processus et la base, et signale une coupure de Home Assistant sans échouer.
