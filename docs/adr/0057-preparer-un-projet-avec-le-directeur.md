# 0057. Préparer un projet avec le directeur : équipes, Jira, ports, découpage en sprint

- Statut : acceptée, faite (2026-11-21)
- Date : 2026-11-19
- Complète : ADR 0050 (tableau agile), ADR 0051 (Jira), ADR 0052 (équipes métier), ADR 0053
  (téléphone et Tailscale)

## Contexte

Le 19 novembre, la personne a ouvert un nouveau projet. Le projet est arrivé nu :
pas d'équipes (`teams.json`), pas de tableau (`tableau.json`), pas de projet Jira suivi
(`jira.json`). Ces réglages sont propres à chaque projet, et rien ne les propose à l'ouverture.
Passer par le directeur n'a pas aidé : il n'a aucun outil pour régler les équipes ou Jira d'un
projet, ni pour créer un projet Jira ou des tickets.

Deux autres défauts sont apparus le même jour :

- **Les ports.** Polyagent écoute sur 4000, les aperçus prennent 5300 et au-delà. Un nouveau
  projet lance souvent son propre serveur (Vite 5173, Spring 8080…) sans savoir quels ports sont
  déjà pris par Polyagent ou par un autre projet ouvert.
- **Le téléphone éjecté.** Tous les serveurs Polyagent posent le même cookie
  `polyagent_appareil`. Un cookie suit l'adresse, pas le port : derrière la même adresse
  Tailscale, appairer le téléphone avec une instance l'éjecte de l'autre.

Enfin, les ADR d'un projet décrivent ce qu'il faut faire, mais personne ne les découpe en cartes
du tableau ni ne propose un sprint.

## Décision

### 1. Une préparation à l'ouverture d'un projet

Quand un projet s'ouvre sans équipes ni tableau, Polyagent le dit (bandeau « Projet à préparer »)
et le directeur mène la préparation, par questions (ADR 0046 : chaque question a une réponse
proposée) :

1. **Les équipes** : celles du dernier projet sont proposées par défaut, la personne coche.
2. **Jira** : « Suivre un projet Jira existant », « En créer un », ou « Pas de Jira ». Pour un
   projet existant, le directeur liste ceux du site (`GET /rest/api/3/project/search`) et propose
   celui dont le nom ressemble au dépôt. L'import des tickets suit l'ADR 0051.
3. **Le port du projet** (voir 3).
4. **Le découpage** des ADR et de la spec en cartes et en un premier sprint (voir 4).

La même préparation reste accessible plus tard : Réglages > Projet > « Préparer le projet ».
Chaque étape peut être sautée ; rien n'est obligatoire pour travailler.

**Fait (partie 1)** : un projet ouvert sans `teams.json`, sans projet Jira suivi et sans
préparation écartée est « à préparer » (`toPrepare`). Le bandeau propose « Préparer avec le
directeur », qui le lui écrit (créé s'il n'existe pas), ou « Ne plus proposer »
(`preparation-projet.json`). Les équipes proposées sont celles d'un autre projet ouvert qui a
choisi les siennes, sinon celles par défaut. API : `GET` et `PUT /api/project/preparer`,
`POST /api/project/preparer/directeur`, `GET /api/jira/projets`. Les étapes 3 (port) et 4
(découpage) viennent d'elles-mêmes ou avec la PR 5 ; l'entrée dans les Réglages n'est pas faite :
on demande au directeur.

### 2. Le directeur crée et modifie dans Jira, toujours après un « oui »

Nouveaux outils du directeur (MCP `polyagent`, outils `direction`) :

| Outil               | Rôle                                                                       |
| ------------------- | -------------------------------------------------------------------------- |
| `preparer_projet`   | règle les équipes et le projet Jira suivi d'un projet ouvert               |
| `jira_projets`      | liste les projets Jira du site                                             |
| `jira_creer_projet` | crée un projet Jira (clé, nom, modèle Scrum ou Kanban)                     |
| `jira_ticket`       | crée ou modifie un ticket : titre, description, critères, priorité, sprint |
| `jira_sprint`       | crée un sprint (objectif, dates) et y place des tickets                    |

Règles :

- **Toute écriture dans Jira passe par une confirmation** de la personne, comme les écritures de
  l'ADR 0051, sauf si elle a coché « Écritures automatiques » dans Réglages > Jira. Créer un
  projet Jira demande toujours un « oui », même en écriture automatique.
- **Jamais de suppression** : ni projet, ni ticket, ni sprint (ADR 0051).
- **Le jeton reste dans Polyagent** : le directeur passe par l'API locale, jamais par Jira
  directement ; il ne voit jamais le jeton.
- Créer un projet Jira demande un compte administrateur Jira. Sans ce droit, le directeur le dit
  et propose « Suivre un projet existant ».

**Fait (partie 2)** : les écritures du directeur attendent dans `jira-ecritures.json` (dossier de
données, gardées au redémarrage). La personne les voit dans le bouton « Jira à valider » (toutes
les pages, téléphone compris) : « Écrire dans Jira » ou « Refuser » ; le directeur reçoit la
réponse dans son terminal (« [Polyagent] Jira : … »). L'écriture automatique ne vaut que pour le
projet Polyagent nommé par le directeur, s'il suit ce projet Jira. Seul le directeur de l'onglet
Direction peut demander une écriture (403 sinon). Détails : ticket du type « Story » (sinon
« Tâche », jamais une sous-tâche), critères dans la description sous « Critères d'acceptation : »
(relus par l'import), sprint sur le tableau Scrum du projet (refus clair sur un Kanban). API :
`POST /api/jira/ecritures`, `GET /api/jira/ecritures`, `POST /api/jira/ecritures/<id>/ecrire` et
`/refuser`.

### 3. Un port par projet, jamais en conflit

- Polyagent tient un **registre des ports** dans son dossier de données (`ports.json`) : 4000
  (Polyagent), la plage des aperçus (5300 à 5499), et le port donné à chaque projet.
- À l'ouverture, un projet reçoit un port libre hors de ces plages, à partir de 6001 (6000 et les autres ports que les navigateurs refusent, ERR_UNSAFE_PORT, ne sont jamais donnés), vérifié
  libre sur la machine. Polyagent lit le port que dit déjà sa configuration (`vite.config`,
  script `--port` ou `PORT=` de `package.json`, `application.properties` ou `.yml` de Spring, à
  la racine et dans `frontend/`, `backend/`…), jamais un fichier `.env`.
- Un projet qui a déjà un port le garde, sauf s'il est pris par Polyagent ou par un autre projet :
  Polyagent en donne un autre et signale le fichier à corriger.
- **Fait (partie 3)** : le port est écrit dans les consignes de chaque agent du projet (« Port du
  projet »), qui l'utilise dans toute configuration nouvelle et corrige le fichier en conflit. Le
  directeur le voit dans l'outil `projets`, la personne dans la bulle de l'onglet du projet. Ce
  n'est pas Polyagent qui modifie le dépôt : ce sont les agents, sur leur branche.

### 4. Découper les ADR en cartes et proposer un sprint

- Outil `proposer_decoupage` : le directeur (ou le chef de projet) lit les ADR « acceptée » non
  faites et la spec, et propose des cartes : titre, description, critères d'acceptation, équipe,
  difficulté (ADR 0040), et l'ADR d'origine.
- La proposition s'affiche comme un **brouillon** dans le tableau : la personne modifie, retire
  ou garde chaque carte, puis « Créer les cartes ». Avec Jira, les cartes deviennent des tickets
  (après confirmation, voir 2).
- Le directeur propose un **premier sprint** : un objectif et les cartes qui tiennent dans la
  durée choisie, d'après les durées mesurées (`durees.json`). La personne valide.

**Fait (partie 4)** : outils `lire_adr` (les ADR de `docs/adr/` sur la branche de base, statut lu
dans le fichier : « à faire » si acceptée et pas dite faite, remplacée ou refusée ; ou le texte
d'une ADR, ou de `docs/spec.md`) et `proposer_decoupage`, pour le directeur et le chef de projet.
Le brouillon est gardé dans `tableau.json` (`draft`) et arrive en direct sur la page avec le
tableau : chaque carte gardée ou non, renommée, dans le sprint ou non, l'objectif et la durée du
sprint, la durée mesurée des cartes du sprint. « Créer les cartes » met celles du sprint dans « À
faire » avec le sprint (refusé si un sprint est en cours), les autres dans le Backlog ; « Jeter
le découpage » ne crée rien. Avec Jira (fait le 2026-11-21) : quand le projet suit un projet Jira, le brouillon propose « Créer
aussi un ticket Jira par carte » ; cochée, c'est la confirmation de la personne. Chaque carte
créée devient un ticket (titre, description, critères) et lui est liée par sa clé : l'import la
retrouve et n'ajoute pas de carte en double. Au premier refus de Jira, les cartes restantes
restent sans ticket et la personne le voit. Le sprint reste dans Polyagent ; `jira_sprint` le
met dans Jira si elle le veut.

### 5. Un cookie d'appareil par instance

Le cookie devient `polyagent_appareil_<instance>`, où `<instance>` est tiré du dossier de
données. Deux instances derrière la même adresse Tailscale ne s'écrasent plus. L'ancien cookie
`polyagent_appareil` est encore lu, jamais écrit : un téléphone déjà appairé reste appairé.

## Conséquences

- Un nouveau projet est prêt (équipes, tableau, Jira, port) en quelques questions, depuis le
  téléphone comme depuis le PC.
- Le directeur gagne des droits d'écriture dans Jira : le garde-fou est la confirmation, et
  l'absence de suppression.
- Les téléphones déjà appairés le restent : l'ancien nom du cookie est encore lu.
- Tests : faux serveur Jira (ADR 0051) étendu à la création de projet, de ticket et de sprint ;
  test du registre des ports avec deux projets ouverts.

## Découpage proposé

1. PR 1 : cookie par instance (5). ~45 min.
2. PR 2 : registre des ports et port du projet (3). ~1 h 30.
3. PR 3 : outils `preparer_projet`, `jira_projets`, bandeau « Projet à préparer » (1, 2 en lecture).
   ~2 h.
4. PR 4 : écritures Jira du directeur (2). ~2 h.
5. PR 5 : découpage des ADR et premier sprint (4). ~2 h 30.
