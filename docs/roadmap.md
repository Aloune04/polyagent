# Roadmap

Où en est Polyagent et ce qui vient ensuite. L'ordre des étapes « À venir » est une proposition :
il se décide au fur et à mesure.

## Fait : le prototype (phases 0 à 8, octobre 2026)

| Phase | Contenu                                                           | Détail         |
| ----- | ----------------------------------------------------------------- | -------------- |
| 0, 1  | monorepo, grille de vrais terminaux                               | ADR 0001, 0010 |
| 2, 3  | un worktree par agent, build automatique, dernière version valide | ADR 0002, 0003 |
| 4     | aperçu live par agent                                             | ADR 0003       |
| 5     | schéma relié à l'aperçu                                           | ADR 0004       |
| 6     | boucle de correction, fusion, push                                | ADR 0005, 0006 |
| 7     | replay, évaluation de Theia, éditeur Monaco                       | ADR 0007, 0008 |
| 8     | commande vocale en français avec confirmation                     | ADR 0009       |

Depuis : dépôt existant (ADR 0011), voix mains libres (ADR 0012), frise d'avancement (ADR
0013), équipes dev, design et marketing avec chef de projet (ADR 0014), un chef par équipe et
choix des équipes d'un projet (ADR 0015), projet et jeton GitHub réglés dans l'IDE (ADR
0016).

Le détail est dans [`../CHANGELOG.md`](../CHANGELOG.md).

## Fait : la vision (novembre 2026)

Les priorités de [`vision.md`](vision.md) :

| Priorité                                                         | Détail         |
| ---------------------------------------------------------------- | -------------- |
| état des agents par les hooks, préparation du dossier d'un agent | ADR 0048, 0049 |
| tableau agile relié au plan et aux agents                        | ADR 0050       |
| Jira Cloud et Server / Data Center                               | ADR 0051       |
| équipes métier : sources, référentiel, validation des décisions  | ADR 0052       |
| téléphone : application, Tailscale, notifications                | ADR 0053       |
| thèmes                                                           | ADR 0054       |

Un critère d'acceptation se coche seul quand la vérification qui le porte passe (ADR 0042). Les
corrections métier gardées sans coach lui sont remises quand il arrive, et les jetons sont dans le
trousseau du système (ADR 0055).

## Fait : préparer un projet et le lancer (fin novembre et décembre 2026)

| Contenu                                                                         | Détail               |
| ------------------------------------------------------------------------------- | -------------------- |
| explorateur de fichiers                                                         | ADR 0047             |
| préparer un projet avec le directeur : Jira, équipes, port, découpage et sprint | ADR 0057             |
| le tableau pilote le travail, kanban à sept colonnes, suivi des sprints         | ADR 0058             |
| de l'idée au projet : tableau des idées, étude, décision                        | ADR 0059, 0064, 0065 |
| écran d'accueil, réglages repris, nouveau projet par une idée                   | ADR 0060 à 0062      |
| onglet Direction calme : seul le directeur se réveille                          | ADR 0063             |
| configuration guidée au premier accueil, projet créé pas à pas depuis une idée  | ADR 0074             |
| documentation de départ de tout nouveau projet, plusieurs cartes d'emblée       | ADR 0075             |
| étudier l'idée avant le projet, suivre l'étude, équipes conseillées par elle    | ADR 0076 à 0079      |
| règles métier : présentées par le directeur, validées par la personne           | ADR 0080, 0081       |
| musique d'ambiance jouée par le code des agents, et rejouée pour un projet      | ADR 0083, 0088       |
| interface, messages du serveur, rôles et voix en anglais                        | ADR 0084, 0086       |
| autonomie du directeur : cartes en place, puis ses propres cartes               | ADR 0085, 0089       |
| bugs vus en tournant la vidéo de démo, essayés en vrai                          | CHANGELOG            |

## À venir

### 1. Solidifier le prototype

- ~~Intégration continue sur GitHub (lint, types, tests serveur et navigateur à chaque PR).~~
  Fait : `.github/workflows/verifications.yml`.
- Windows : utilisé au quotidien, installation refaite depuis un clone neuf (décembre 2026).
  Reste : un essai sur un PC ou un compte Windows neuf (sans Node, pnpm ni Claude Code). macOS :
  jamais essayé.
- Bac à sable pour les agents (ADR 0056 : garde-fous faits ; conteneur au choix plus tard) et liste de commandes
  autorisées : point ouvert du plan.
- ~~Nettoyage des anciennes sorties de build gardées pour le replay.~~ Fait : 30 gardées par
  agent (`REPLAY_KEEP`).
- ~~La veille ne doit pas couper une commande longue.~~ Fait (ADR 0041) : un agent dont l'IA
  a une commande en cours reste éveillé. Constat d'origine, sur un vrai projet
  (5 novembre 2026) : l'agent lance `mvn verify` (tests d'intégration), reste `idle` 2 minutes
  (`DEFAULT_SLEEP_MS`) pendant qu'elle tourne, sa veille arrête le terminal et tue la commande,
  puis il se réveille en attendant des tests qui ne tournent plus (restes `postgres` et
  `testcontainers/ryuk` dans Docker). À étudier : ne pas endormir un agent dont le terminal a un
  processus enfant actif, et signaler au chef une commande interrompue par la veille.
  L'ADR-0031 parle encore de 10 minutes pour les onglets en arrière-plan : à aligner.
- ~~Un build rouge sans rapport avec l'agent.~~ Fait pour l'essentiel (ADR 0043) : quand la
  branche de base échoue de la même façon sur des fichiers que l'agent n'a pas modifiés, le chef
  de projet est prévenu et l’agent épargné. La réinstallation des dépendances est faite (ADR 0049). Constat
  d'origine : un développeur back a un build
  en échec à cause d'une dépendance du front absente de son worktree (`@rive-app/react-canvas`).
  Les mêmes erreurs ne sont renvoyées qu'une fois et l'escalade attend 3 essais : l'agent reste
  bloqué sans que personne soit prévenu. À étudier : le dire au chef de projet, ou installer les
  dépendances du worktree quand le `package.json` change.
- ~~Codes couleur dans les erreurs renvoyées aux agents.~~ Fait : les séquences ANSI
  sont retirées à la source et avant la frappe dans le terminal de l'agent.

### 2. Installeur

- Fait, première étape (ADR 0066) : script d'installation dans le dépôt (`installer.cmd`,
  `installer.sh`) et raccourci « Polyagent ». Essayé sous Windows, Ubuntu
  (Docker) et sur un vrai PC Linux.
- Application de bureau `.dmg` (macOS) et `.exe` (Windows), avec l'interface actuelle et le
  serveur embarqués.
- À trancher : Electron (Node déjà embarqué, le serveur tourne tel quel, plus lourd) ou Tauri
  (léger, mais le serveur Node doit être livré à part). Une ADR fixera le choix.

### 3. ~~Accès depuis n'importe quel appareil~~ Fait

- Sur le Wi-Fi de la maison, `pnpm demarrer --reseau` et appareils appairés par QR code
  (ADR 0034) ; de partout, HTTPS par Tailscale, application installable, notifications
  (ADR 0053). Essayé sur un vrai iPhone par Tailscale (18 novembre 2026) : appairage par QR code,
  écran d'accueil, notification et ouverture de l'agent.

### 4. Équipes, suite

- ~~Hooks de Claude Code pour qu'un chef sache tout de suite qu'un agent a fini.~~ Fait (ADR
  0048).
- Outils des chefs avec d'autres IA que Claude Code (Codex, Gemini CLI).
- D'autres équipes fournies (données, support, documentation), à la demande.

### 5. Voix, suite

- ~~Whisper pour la reconnaissance (meilleure sur les noms techniques, marche dans tous les
  navigateurs).~~ Fait (ADR-0070) : Whisper local ou d'OpenAI, au choix dans Réglages > Voix.
- Mot d'éveil entendu sur l'ordinateur (Porcupine, openWakeWord…) si l'écoute permanente par
  le navigateur gêne (ADR 0012).
- Interprétation des phrases libres par un modèle d'IA qui appelle les mêmes actions, avec la
  même confirmation avant les actions risquées.

### 6. Au-delà du front

- ~~Explorateur de fichiers (ADR 0047).~~ Fait : panneau Fichiers, Ctrl+P.
- ~~Mesure du temps perdu (ADR 0045).~~ Faite : Réglages > Temps. ~~Questions validées par lot
  (ADR 0046).~~ Faites : bouton « À valider ».
- Projets avec backend (Node, Java avec Maven ou Gradle ; ADR 0042 et 0044 faites) : builds plus longs, statut « build en cours » clair.
- Plusieurs projets, ordre de fusion assisté entre agents.
- Débogueur et extensions : revoir Theia si ces besoins deviennent prioritaires (ADR 0008).

## Hors périmètre pour l'instant

Travail à plusieurs utilisateurs sur le même projet, hébergement cloud géré, extensions
tierces.
