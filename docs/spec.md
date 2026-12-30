# Spécification de Polyagent

État : prototype complet (phases 0 à 8 du plan, octobre 2026). Ce document décrit ce que fait
le logiciel aujourd'hui. Les choix qui l'expliquent sont dans [`adr/`](adr/README.md), la vision
de départ dans [`plan-multi-ide-ia.md`](plan-multi-ide-ia.md) et la suite dans
[`roadmap.md`](roadmap.md).

## 1. Objectif

Polyagent est un IDE dans le navigateur où plusieurs agents IA de code (Claude Code, Codex,
Gemini CLI, Aider…) travaillent en parallèle sur le même projet, chacun sur sa tâche. On suit
leur travail sous deux formes reliées entre elles : le schéma de l'architecture qui se
construit, et le vrai rendu de l'application dans un aperçu live.

Le prototype travaille sur un seul projet front (React + Vite + TypeScript), sur la machine de
l'utilisateur, pour un seul utilisateur.

## 2. Règles garanties

1. **Un agent = un worktree git = une branche = un terminal.** Deux agents ne partagent jamais
   un dossier, et la branche `main` n'est jamais modifiée directement par un agent.
2. **L'aperçu n'affiche jamais du code qui ne compile pas.** Il garde la dernière version dont
   le build a réussi.
3. **Rien n'est commité sans build réussi.** Le commit est refusé tant que le build des
   fichiers actuels n'est pas vert.
4. **Rien n'est fusionné ni poussé sans l'accord de l'utilisateur** : bouton avec confirmation,
   ou « oui » à voix haute.
5. **`main` n'avance qu'en fast-forward vers une branche qui compile.**
6. **Le schéma et l'aperçu sont liés** : un nœud mène à ses éléments dans le rendu, et un
   élément du rendu mène à sa ligne de code.

## 3. Vocabulaire

| Terme              | Sens                                                                           |
| ------------------ | ------------------------------------------------------------------------------ |
| Projet             | le dépôt git de base (`.workspaces/project`), créé depuis `templates/demo-app` |
| Agent              | une tâche confiée à une IA : worktree, branche `agent/<nom>`, terminal, build  |
| Agent factice      | script qui imite une IA (scénarios « composant » et « erreur ») pour tester    |
| Build              | `npm run build` du projet (`tsc --noEmit && vite build`) sur une copie figée   |
| Aperçu             | rendu du dernier build réussi (`/preview`) ou version live (`/live`)           |
| Nœud               | un fichier de `src/` dans le schéma                                            |
| Étape d'historique | un build, commit, message renvoyé, conflit ou fusion, rejouable                |

## 4. Fonctions

### 4.0 Écran d'accueil (ADR-0060)

- Sans projet donné au lancement, Polyagent démarre sans projet ouvert : rien ne tourne. La page
  montre l'écran d'accueil : reprendre la dernière session (dernier projet devant, autres onglets
  et Direction à côté), un projet récent, « Nouveau projet » ou « Ouvrir un projet ».
- En bas de l'écran d'accueil, une usine animée faite de grains (ADR-0093) : le pointeur creuse le
  sable et écarte les grains. Immobile si l'appareil demande moins d'animations. Le bouton « note de
  musique » la fait jouer (ADR-0094) ; le son est toujours coupé à l'ouverture.
- Au premier accueil (`firstRun`, ADR-0074), « Démarrage guidé » aide à connecter les IA,
  GitHub et Jira, puis enchaîne sur la création du projet (« Configuration guidée » dans les réglages). `PUT /api/settings/installation` accepte `{ folder?, tracking?, voiceDirector? }`.
  Un objet vide reporte la configuration sans rouvrir l’assistant au démarrage suivant.
- « Nouveau projet » et « Lancer le projet » sur une idée utilisent `POST /api/project/guide`
  avec `{ name, description, ideaId?, folder?, template, tracking, jira?, teams, ai?, startChef }`.
  Le suivi vaut `kanban`, `jira` ou `libre`. Le projet s’ouvre dans un onglet. Avec `startChef`
  (case cochée par défaut dans l’assistant quand une IA est prête),
  le chef démarre et le directeur reçoit le projet à suivre. Le lancement différé utilise
  `POST /api/project/guide/lancer` avec `{ id }`. Les deux appels renvoient `{ id, warning? }`.
- Avant le suivi, l’assistant demande si l’idée est prête (ADR-0076). « Oui, étudier » la pose sur le
  tableau blanc (`/api/idees/…`) à la dernière étape, demande son étude et n’ouvre aucun projet. Les
  choix (`choix` de `POST /api/idees/idees/<id>/etude`) sont gardés dans `plan` de l’idée et
  préremplissent le lancement (ADR-0077). Les équipes conseillées par l’étude (`equipes` de la partie
  `chef`) sont gardées dans `study.teams` et cochées au lancement (ADR-0079).
- Tout projet créé a dans son premier commit une documentation à compléter (ADR-0075) : `docs/spec.md`,
  `docs/adr/README.md`, `docs/roadmap.md`, `docs/runbook.md`, `docs/tutoriel.md`, `CHANGELOG.md`. Un
  dépôt ouvert ou cloné n’est pas modifié. Avec un tableau, le chef propose d’abord un découpage.
- « Autres façons de démarrer » conserve le tableau des idées, la Direction seule et la création
  rapide (ADR-0062). `POST /api/accueil/reprendre` `{ direction: true, relance }`.
- Agents à relancer : seulement les chefs (par défaut), tous, ou aucun. Les autres restent en
  veille, sans terminal ni build, et se réveillent sur un message.
- Un projet donné au lancement (`--projet`, `MULTI_IDE_PROJECT`) s'ouvre directement, tous ses
  agents relancés. `POLYAGENT_ACCUEIL=non` rouvre aussi le dernier projet sans écran d'accueil.
- `GET /api/accueil`, `POST /api/accueil/reprendre` `{ projets?, relance }`.
- « Création rapide » peut reprendre les réglages d'un projet récent (ADR-0061) : équipes, lien
  Jira, intégration continue. `POST /api/project/new` `{ …, reglagesDe }`. Les clés sont déjà
  communes à tous les projets.
- Onglet Direction (ADR-0063) : à son ouverture, seul le directeur repart ; ses collègues
  restent en veille, quel que soit le choix, et se réveillent quand on leur écrit. Un projet créé
  par le formulaire fait venir le directeur, qui demande sur quoi on travaille et propose la page
  Idées. `POST /api/project/new` `{ …, directeur: true }`.
- « Partir d'une idée » ouvre un tableau des idées neuf (ADR-0064) : les idées déjà là sont
  rangées dans « Anciennes idées », avec leur étude, et peuvent ressortir. Une idée lancée ou
  refusée est rangée d'elle-même. `POST /api/idees/ranger`,
  `POST /api/idees/idees/:id/ressortir`.
- Un POC ou un lancement par le directeur (ADR-0065) crée le dépôt sans chef de projet. Un rapport
  part au directeur, qui prépare le projet avec la personne (projet Jira créé avec son accord ou
  suivi, équipes), puis lance le chef de projet avec `lancer_chef`.
  `POST /api/direction/lancer-chef` `{ projet, consigne? }`.
- Onglet Direction : le directeur seul, en haut à gauche ; les autres agents n'y ont leur terminal
  que s'ils travaillent, attendent la personne ou sont en erreur. Après un POC ou un lancement, la
  personne reste dans l'onglet Direction, le projet s'ouvre en arrière-plan.

### 4.1 Terminaux

- Grille de terminaux xterm.js, chacun relié à un vrai pty (node-pty) par WebSocket.
- Création, fermeture, redimensionnement. À la reconnexion, les ~100 derniers Ko de sortie sont
  renvoyés.
- 12 terminaux actifs au maximum (agents compris, tous les onglets ensemble), réglable dans
  Réglages > Projet (ou par `MAX_TERMINALS` tant qu'aucune limite n'y est enregistrée).
- Choix du type de terminal : PowerShell, Git Bash (si Git for Windows est installé) ou invite
  de commandes sous Windows ; bash, zsh, fish ou sh ailleurs. Le choix est retenu par le
  navigateur.
- Langue de l'interface, français ou anglais (ADR-0084) : première étape de la configuration guidée,
  écran d'accueil, Réglages > Apparence. Gardée par le navigateur, sa langue à défaut de choix. Les messages du
  serveur sont traduits par la page ; la voix écoute et parle dans cette langue (ADR-0086).
- « Musique d'ambiance » (ADR-0083), coupée par défaut, choix gardé dans le navigateur : la page lit
  toutes les 8 s les agents au travail des projets ouverts et leurs lignes ajoutées
  (`GET /api/agents/<id>/diff`), et en joue les notes. Elle baisse quand quelqu'un parle.
  La note lance la musique et ouvre son panneau : curseur de volume (0 à 100 %, 50 % au départ, gardé dans
  le navigateur) et « Couper la musique ». Sans agent au travail, il dit pourquoi rien ne joue. Le même curseur est dans la fenêtre de « Rejouer la musique ».
- « Rejouer la musique du projet » (ADR-0088) : la page lit `GET /api/project/partition` et joue les
  étapes du projet affiché en une à trois minutes, avec avancement, pause, arrêt et qui joue. La
  musique en direct se tait pendant ce temps, puis reprend. Sans historique, la page le dit.
- « Zoom au survol » agrandit un terminal quand la souris reste dessus (ordinateur seulement) : les
  lettres grossissent, le nombre de colonnes et de lignes ne change pas (ADR-0082).
- « Bloc de discours » (ADR-0095) : zone d'écriture en bas de chaque terminal d'agent. Entrée envoie,
  Maj+Entrée passe à la ligne, le brouillon est gardé par agent. Bloc vide, les touches de commande
  vont à l'IA ; devant un menu de l'IA, toutes. Un texte commencé n'est jamais envoyé à un menu.
- Le clavier va au terminal où la souris reste une demi-seconde, cliqué ou mis en plein écran. Jamais
  pendant une saisie ailleurs, ni depuis un champ rempli, l'éditeur ou une fenêtre ouverte.
- À la connexion, `/ws/terminals/<id>` envoie d'abord `state` (taille, écran et historique récent),
  puis `output`, et `size` à chaque changement de taille, demandé par n'importe quelle page : toutes
  dessinent à cette taille (ADR-0095).
- « Bureau » (ADR-0099) remplace la grille par les agents dans un open space, dans tous les onglets, y
  compris Direction. Éteint par défaut, retenu par le navigateur. Au travail ou en erreur : à son
  bureau ; en attente : main levée, question au-dessus ; prêt à fusionner : un dossier à la main ; en
  veille : endormi ; au repos : promenade, café, discussion (décor, sans jeton). Le tableau blanc compte
  les agents par état, huit notes au plus par colonne. Un clic ouvre le terminal à côté ; « Schéma »,
  « Aperçu » et un nouveau terminal ramènent à la grille. Personne ne marche si le système demande moins
  d'animations.

### 4.2 Agents

- « + Nouvel agent » : nom, tâche, et la commande lancée dans le terminal (Claude Code, Codex,
  Gemini CLI, Aider, shell seul, autre commande, ou agent factice), le modèle (passé en
  `--model`, nom simple uniquement) et le terminal. Ces choix sont proposés par défaut pour
  l'agent suivant.
- IA de chaque rôle (ADR-0068) : « Réglages », onglet IA, donne aux nouveaux agents d'un rôle
  (chefs compris) Claude Code, Codex, ou l'un puis l'autre si le premier n'est pas prêt
  (`GET` et `PUT /api/settings/moteurs`, `{ role, engines }`). Codex tourne sur la connexion
  de la personne (`codex login`, abonnement ChatGPT ou clé) ; Polyagent lit seulement son mode
  de connexion. Chaque agent Codex reçoit un profil `<CODEX_HOME>/polyagent-<projet>-<agent>.config.toml`
  (`codex --profile`) : outils MCP de Polyagent, fin de tour par `notify`, worktree de
  confiance, `.git` du dépôt inscriptible pour ses commits. Le `config.toml` de la personne
  n'est pas modifié ; le profil est supprimé avec l'agent. À la reprise : `codex resume --last`.
- Modèles : aucun nom n'est écrit dans les écrans. Le serveur lit ceux de chaque IA installée
  (alias `opus`, `sonnet`, `haiku` de Claude Code, `codex debug models` sans les modèles cachés,
  `opencode models`, `GET /api/tags` d'Ollama) au démarrage et par « Actualiser » (Réglages > IA),
  les garde dans `<données>/modeles.json` et les sert par `GET /api/modeles` (`POST` : relire).
  Les champs « Modèle » (nouvel agent, Coûts, Ollama) sont des listes groupées par IA et
  fournisseur, avec « Autre… » pour taper un nom que l'IA n'annonce pas encore.
- OpenCode (ADR-0068, étape 4) : prêt dès qu'il est installé (ses fournisseurs se connectent par
  `opencode auth login`, Ollama n'en demande pas). Le terminal de chaque agent reçoit
  `OPENCODE_CONFIG` vers `<état>/opencode/<agent>.json` : les outils MCP de Polyagent, ajoutés à
  la configuration de la personne. Modèle : `--model fournisseur/modèle`. Reprise :
  `opencode --continue` ; vidage du contexte : `/new`. Ses jetons ne sont pas comptés.
- L'agent reçoit un worktree `.workspaces/agents/<nom>` sur la branche `agent/<nom>`.
- Projet : le modèle de démo copié dans `.workspaces/project`, ou un dépôt existant ouvert tel
  quel (ADR-0011), choisi dans « Réglages » ou par `MULTI_IDE_PROJECT` : dossier du PC, clone
  d'un dépôt GitHub, ou nouveau projet (application web ou dossier vide). L'IDE change de projet
  sans redémarrer ; les agents du projet quitté reviennent quand on le rouvre (ADR-0016). Un
  dépôt sans commit reçoit un premier commit vide ; un dépôt sans application web s'ouvre sans
  build ni aperçu. Build, aperçu, schéma et éditeur portent sur le
  dossier de l'application web du dépôt (`frontend/`…), trouvé seul ou donné par
  `MULTI_IDE_APP`.
- Panneau de l'agent : statut du build, erreurs, nombre de fichiers modifiés et de commits,
  boutons « Diff et commit », « Fusionner », « Aperçu », case « Auto-correction ».
- Diff : différences de la branche (commits et fichiers non commités) avec `main`. Commit avec
  message, ou annulation des modifications non commitées.
- Suppression : arrête le terminal, supprime le worktree et la branche (avec confirmation si
  des modifications seraient perdues).
- Au redémarrage du serveur, les agents sont retrouvés à partir de leurs worktrees, avec un
  nouveau terminal dans leur dossier. Leur IA y est relancée avec sa commande d'origine ;
  Claude Code reprend sa dernière conversation (`--continue`), Codex sa dernière session dans
  le dossier de l'agent s'il en a une, les autres IA reçoivent à nouveau leur rôle et leur tâche
  (ADR-0020).
- Le dossier d'état garde `reprise.json` : les agents en plein tour (au travail ou sur un menu
  d'autorisation) et les messages gardés pour eux, écrits peu après chaque changement. À la
  reprise de sa conversation, un agent interrompu reçoit « Polyagent a redémarré pendant ton
  tour… reprends là où tu en étais », puis ses messages gardés, une fois son IA prête.
- À chaque relance, `.polyagent/agent.md` est réécrit d'après la fiche actuelle du rôle et les
  sections actuelles de Polyagent (référentiel métier, façon de mener une équipe, façon de
  travailler…) ; la tâche, la passation et la section « Tes outils » sont gardées. S'il a changé
  et que l'agent reprend sa conversation, il reçoit d'abord « Tes consignes ont changé… relis
  .polyagent/agent.md en entier ». Un agent créé avant une ADR applique ainsi les consignes
  d'aujourd'hui (le tableau, ADR-0058 et 0072 ; le référentiel `docs/metier/`).

- Préparation (ADR-0049) : Réglages > Projet garde un script de préparation et un script de
  rangement, dans le dossier d'état, jamais dans le dépôt, et en propose un tant qu'il n'y en a
  pas (copie des `.env*` ignorés par git, `mvn -B -q dependency:go-offline` pour un `pom.xml`).
  Le script de préparation tourne dans le worktree d'un nouvel agent avant son IA, avec
  `POLYAGENT_BASE`, `POLYAGENT_WORKTREE` et `POLYAGENT_AGENT`, sous `sh` (Git Bash sous Windows,
  sinon PowerShell), 10 min au plus. S'il échoue, l'IA attend : le panneau montre la fin de sa
  sortie, « Relancer la préparation » et « Lancer quand même »
  (`POST /api/agents/<id>/preparation`, `/lancer`). Le script de rangement tourne avant la
  suppression du worktree. Réglage : `GET`/`PUT /api/project/preparation`.
- Dépendances partagées (ADR-0049) : avant la création d'un agent et après une fusion, si le
  `package-lock.json` du dossier du projet a changé depuis la dernière installation, Polyagent
  réinstalle (`npm ci`) une fois, sans renvoyer d'erreurs de build pendant ce temps, puis relance
  les builds en échec. Un échec est dit au chef de projet.

### 4.2 bis Frise d'avancement

- Sous la barre du haut, un bouton par agent : point coloré, nom, cinq traits d'étape. Couleur,
  par priorité : rouge si l'IA attend une réponse, orange si conflit ou build en échec, bleu si
  build en cours ou terminal actif, vert si des commits sont prêts sans modification en cours
  et que le build réussit, gris sinon.
- Étapes : 1 créé, 2 modifie, 3 build réussi, 4 commité, 5 fusionné.
- Survol ou focus : bulle avec branche, tâche, état, question posée, étape, dernier événement
  et commande lancée. Clic : l'agent devient celui de l'aperçu et son panneau clignote.
- Défilement horizontal au-delà de la largeur ; compteur des agents en rouge qui y mène tour à
  tour. Légende masquée sous 1100 px.
- Activité (`AgentInfo.activity`) : `working` tant que le terminal écrit, puis après 1,5 s de
  silence `waiting` (avec `question`) si la sortie finit par une question, `idle` sinon
  (ADR-0013).
- Pour Claude Code, l'état vient de ses hooks (ADR-0048) : au lancement, un fichier de réglages
  passé par `--settings` déclare des hooks HTTP vers `POST /api/agents/<id>/etat`.
  `UserPromptSubmit`, `PreToolUse` et `PostToolUse` → `working` ; `Notification` d'autorisation
  ou de question → `waiting` ; `Stop` → `idle`, ou `waiting` si le tour finit sur une question.
  Le terminal ne donne plus que le texte de la question et de son menu ; une forme inconnue
  attend avec le message du hook. 60 s sans hook ni sortie en travaillant ramènent à la lecture
  du terminal.

### 4.2 ter Rôles, équipes et chef de projet

- Rôle : fichier Markdown (en-tête `nom`, `equipe`, `ia`, `modele`, `description`, `outils`,
  `mcp`, `autoriser`, puis consignes). Équipe : JSON `{ nom, description, chef, ordre, roles }`.
  Fournis : équipes `dev` (architecte, dev-front, dev-back, testeur, relecteur, securite),
  `design` (designer-ux, designer-ui, redacteur-ux), `marketing` (redacteur-marketing, seo,
  traducteur), `juridique` (dpo, juriste-ia, juriste-licences, juriste-marketing) et
  `innovation` (veilleur, critique, innovateur, coach-competences), chacune avec son chef, et le rôle
  `chef-de-projet`. `ordre` dans le JSON place
  l'équipe dans les listes. Le dossier `.polyagent/` du projet remplace ou complète ces
  fichiers, par id.
- Création avec `role` : IA et modèle du rôle sauf choix contraire ; `.polyagent/agent.md`
  écrit dans le worktree (consignes, tâche, règles de Polyagent), exclu de git ; quand le
  terminal est calme après le démarrage de l'IA (au plus 2 min), une ligne lui demande de lire
  ce fichier puis de faire sa tâche. Si le terminal est revenu au shell (IA introuvable),
  `AgentInfo.startError` le dit, jusqu'à ce qu'un programme y tourne de nouveau.
- IA arrêtée toute seule (ADR 0087) : toutes les 30 s, Polyagent regarde si le terminal de chaque IA
  est revenu au shell, et le confirme 5 s plus tard. `startError` le dit alors aussi, avec une annonce
  et une notification, une fois. `POST /api/agents/<id>/reveil` (« Relancer l'IA ») rouvre un terminal
  et reprend la conversation. Rien n'est relancé sans la personne. Un directeur arrêté n'est pas prêt :
  questions et comptes rendus attendent, et `ask.held` le dit.
- La commande de l'IA est tapée après le premier build de la branche, sauf pour un rôle avec
  `outils: polyagent` (les chefs, qui ne modifient pas le code) : son IA démarre tout de suite.
- Rôle avec `outils: polyagent` et Claude Code : lancé avec `--mcp-config` (serveur MCP
  `polyagent` : `equipes`, `agents`, `creer_agent`, `message_agent`, via l'API locale) et
  `--allowedTools mcp__polyagent`.
- Message à un agent : une ligne tapée puis Entrée, seulement si une IA tourne dans le
  terminal (409 sinon). Si l'IA attend sur un menu numéroté, « oui » envoie `1` et « non »
  Échap. Voix : « dis / demande / écris à <nom, rôle ou agent N> … », « réponds oui|non à … ».
- `mcp` : sources OpenLegi (`legifrance`, `eurlex`, `rne`, `bodacc`, `bofip`, les autres
  ignorées). Avec Claude Code et un jeton OpenLegi (réglages, sinon `OPENLEGI_TOKEN`), la
  configuration MCP de l'agent (`state/mcp/<agent>.json`, mode 600, supprimée avec l'agent)
  reçoit un serveur `http` par source, `https://mcp.openlegi.fr/<source>/mcp` avec
  `Authorization: Bearer <jeton>`, et `--allowedTools mcp__<source>`. Sans jeton : rien.
  `autoriser` : `WebSearch` et `WebFetch` seulement, ajoutés à `--allowedTools`.
  `roles-actuels: oui` : les fiches de rôle et d'équipe en usage (Polyagent puis projet) sont
  copiées dans `.polyagent/roles-actuels/` du worktree, exclu de git.
- `mcp` accepte aussi les serveurs gratuits de Polyagent (ADR-0019) : `context7`, `exa`,
  `socket` (distants), `playwright`, `chrome-devtools`, `a11y` (`npx`, `cmd /c npx` sous
  Windows), `semgrep`, `arxiv` (`uvx`), à version fixée. Programme absent : serveur omis,
  signalé dans `agent.md`, section « Tes outils », qui décrit chaque serveur et donne
  l'adresse de l'aperçu (`/live/<agent>/`, `/preview/<agent>/`). Clés facultatives :
  `CONTEXT7_API_KEY` (en-tête Bearer), `EXA_API_KEY` (paramètre d'URL).
  `skills` : skills de `packages/server/skills/` copiées dans `.claude/skills/<skill>/` du
  worktree, exclu de git.
- `GET /api/tools` : les serveurs (disponibles ou non, rôles qui s'en servent) et les plugins
  Claude Code conseillés, avec leur commande.
- Jeton OpenLegi : `PUT /api/settings/openlegi { token }` ; vérifié par une requête MCP
  `initialize` sur `/legifrance/mcp` (401 ou 403 : refusé ; injoignable : gardé) ;
  `SettingsResponse.openlegi` n'en donne que les quatre derniers caractères.
- Bouton « Chef de projet » : va au chef s'il existe, sinon ouvre la création avec ce rôle.
- Chef de projet sans objectif : sa tâche devient « Aucun objectif donné : lis la documentation
  du projet, dis où il en est et propose la prochaine étape avec son plan. » Ses consignes lui
  font lire README, CLAUDE.md ou AGENTS.md et `docs/` ou `doc/` avant tout plan.
- Chef d'équipe (ADR 0015) : rôle désigné par `chef` dans le JSON de l'équipe (`chef-dev`,
  `chef-design`, `chef-marketing`), avec `outils: polyagent`. `AgentInfo.role` porte `team`
  et `leads` (`team` ou `project`), `AgentInfo.parent` l'agent qui l'a créé.
- Création par un chef (`parent`) : un chef d'équipe ne crée que les rôles de son équipe ; le
  chef de projet ne crée que le chef d'une équipe choisie (un seul par équipe), ou les membres
  d'une équipe choisie sans chef. Sinon 403 (409 si l'équipe a déjà son chef).
- Équipes du projet : `selected` dans `GET /api/roles`, modifiées par `PUT /api/teams`,
  gardées dans `teams.json` de l'état ; toutes par défaut. `GET /api/roles?agent=<id>` ne
  renvoie que l'équipe d'un chef d'équipe, ou les équipes choisies et leurs chefs pour le chef
  de projet.
- Serveur MCP d'un chef d'équipe : `agents` ne montre que son équipe et son chef de projet,
  `message_agent` n'écrit qu'à eux. Un message à un chef commence par le nom de l'expéditeur
  (« [Chef d'équipe dev] … »), sauf un simple « oui » ou « non ».
- Frise : groupée par équipe (chef de projet, puis chaque équipe, chef en tête, puis les agents
  sans équipe). Voix : « le chef design », « le chef de l'équipe dev », « le chef du
  marketing » ; « le chef » seul est le chef de projet.

- Référentiel métier (ADR-0052) : une équipe déclare `"metier": "ecrit"` (design, juridique,
  marketing) ou `"lit"` (dev) dans son fichier. Les rôles des équipes qui écrivent reçoivent dans
  `agent.md` la règle de `docs/metier/` : glossaire, règles, et décisions de la forme `## D-012
…` avec équipe, source et statut ; sans source, « à valider » ; seule la personne valide. Les
  rôles des équipes qui lisent le consultent avant de coder et signalent une contradiction à
  leur chef par une question qui commence par « Désaccord : ».

- Vue « Métier » du panneau (`GET /api/metier`, ADR-0081) : les règles validées par la personne, par
  équipe, avec leur source, lues dans `docs/metier/decisions.md` de la branche principale et des
  branches des agents (« pas encore fusionnée »). Relue toutes les 30 s. Une décision sans source
  n'est jamais comptée validée.
- Décisions à valider (ADR-0081) : regroupées et données une fois au directeur, sinon au chef de
  projet, quand l'équipe qui les écrit est au repos (`decisions-presentees.json`). Il enregistre la
  réponse de la personne avec l'outil `trancher_decision`.
- Enregistrer une décision (ADR-0080) : outil MCP `enregistrer_decision` des équipes `"ecrit"`
  (`POST /api/agents/<id>/decision`, `titre`, `source`, `detail`) ; numéro pris par le serveur,
  statut « à valider », écrit sur la branche de l'agent.
- Valider ou refuser une décision (`POST /api/metier/decisions/<D-…>`,
  `action` : `valider` ou `refuser`, `note` obligatoire pour un refus) : sa ligne « Statut » est
  réécrite dans `decisions.md`, sur la branche de l'agent si elle n'est pas encore fusionnée,
  sinon sur la branche de base par un commit de ce seul fichier (refusé si le dossier du projet
  n'est pas sur la branche de base). Validée sans source, sa source devient « décision de la
  personne ». Un refus part, avec sa raison, au coach de compétences du projet pour qu'il
  améliore la fiche du rôle ; sans coach, il est gardé dans `corrections-metier.json` et remis
  au coach quand il arrive, le plus ancien d'abord, un à chaque fois qu'il est au repos.

### 4.2 ter A Mes IA (ADR-0069, étape 1)

- Réglages > IA commence par « Mes IA » : les IA que les agents peuvent utiliser, ajoutées une à
  une (« Ajouter une IA ») : Claude (abonnement ou clé API Anthropic), Codex (abonnement ChatGPT
  ou clé API OpenAI), OpenCode (ses fournisseurs), DeepSeek, Kimi, GLM (clé, servis par Claude
  Code), Ollama (sur ce PC, modèle choisi dans la liste). Une même IA peut être ajoutée plusieurs
  fois. Chaque ligne dit si elle est prête ou ce qui lui manque ; elle peut être montée,
  descendue, mise en pause ou retirée.
- API : `GET /api/ia` (liste et genres d'IA), `POST /api/ia` (ajout), `PUT /api/ia/<id>`
  (nom, clé, adresse, modèle, pause ; clé vide : retirée), `DELETE /api/ia/<id>`,
  `PUT /api/ia/ordre` `{ ids }` (toutes les IA, dans le nouvel ordre).
- Les clés vont dans le trousseau (`ia:<id>`), jamais dans `reglages.json` ni renvoyées à la page
  (seuls leurs 4 derniers caractères). Elles arrivent au terminal de l'agent par ses variables :
  Claude Code les lit par son `apiKeyHelper` (`POLYAGENT_ANTHROPIC_KEY`), Codex par un fournisseur
  de son profil (`env_key = "POLYAGENT_OPENAI_KEY"`), les fournisseurs comme en ADR-0036. Les clés
  du PC (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) sont retirées du terminal.
- Au premier appel, la liste est remplie d'après l'existant : Claude Code installé, Codex
  connecté, OpenCode installé, fournisseurs avec clé (clé reprise).
- Un nouvel agent sans IA imposée prend la première IA prête et dans son quota ; « Nouvel agent »
  propose aussi « Mes IA » par leur nom (`ia` dans `POST /api/agents`). Une limite d'usage met de
  côté l'IA (une clé a son propre quota ; un abonnement, celui de son programme) et l'agent passe
  à la suivante de la liste.
- Anciens écrans retirés (ADR-0069, étape 4) : « IA par rôle » (ADR-0068) et l'écran des
  fournisseurs de Claude Code (ADR-0036), avec le choix du fournisseur dans « Nouvel agent ».
  Leurs réglages ne comptent que tant que « Mes IA » est vide ; les fournisseurs avec clé y sont
  repris au premier appel. Réglages > IA garde « Mes IA », la grille des modèles par difficulté
  (repliée sous « Avancé », `GET`/`PUT /api/settings/difficulte`) et les modèles disponibles.
- Grille par défaut (ADR-0069) : tirée des modèles de la première IA prête de « Mes IA » (ceux que
  son outil annonce, Réglages > IA > Modèles disponibles), rangés en quatre niveaux par leur tarif
  (Réglages > Coûts), sinon par leur famille (`mini`, `haiku`, `flash` en bas ; `opus`, `pro`,
  `max` en haut). Un modèle par tarif, du moins cher au plus cher, réparti sur les quatre niveaux ;
  jamais de modèle de pointe. Sans IA dont on lit les modèles : `haiku, sonnet, sonnet, opus`.
  Elle est tirée de nouveau à chaque changement de « Mes IA », de tarifs ou de modèles lus. Un niveau
  choisi par la personne passe devant (« choisi ») ; « Revenir à la grille par défaut » les vide
  (`GET /api/settings/difficulte/origine` dit d'où vient la grille). Les noms de la grille ne
  sont passés qu'à l'outil dont ils viennent : une autre IA garde son modèle par défaut. Une
  restriction se règle désormais par projet et par rôle (Réglages > Projet > « IA permises »).

### 4.2 ter bis Bascule d'IA (ADR-0068)

- Une autre IA reprend la tâche d'un agent dans le même worktree et sur la même branche.
  Le terminal est recréé si le fournisseur a besoin de changer ses variables d’environnement.
  Les fichiers restent en place sans commit. Le changement peut suivre une limite lue dans le
  terminal (Claude Code : « usage limit reached », « 5-hour limit reached ∙ resets 3pm » ;
  Codex : « You've hit your usage limit… try again in … »). La personne peut aussi choisir
  « Changer d'IA » dans le panneau de l'agent. Un chef dispose de l'outil MCP `changer_ia`.
- Pour « Mes IA », Polyagent suit séparément les quotas d’abonnement du compte Claude
  (barre d’état) et de Codex (compteurs des sessions locales récentes). Au seuil (90 % par
  défaut, Réglages > Projet, de 50 à 99 %)
  sur l’une des périodes, il privilégie un autre abonnement ou une IA locale disponible et
  autorisée pour le rôle et le projet. Un tour commencé se termine. La bascule se fait au
  prochain message envoyé par Polyagent ou à l’attribution d’une nouvelle tâche. Les saisies
  directes dans le terminal ne passent pas par ce contrôle.
- Si toutes les IA autorisées approchent de leur plafond, l’agent utilise encore son solde.
  À épuisement, toutes les autres IA configurées et permises peuvent servir, y compris les
  clés payantes configurées. Sans relais, Polyagent vérifie chaque minute si une IA est
  redevenue disponible. Les quotas d’abonnement sont partagés entre les projets du serveur.
- Pause propre (ADR-0073) : au-delà du seuil, si aucune autre IA ne peut prendre le relais,
  chaque agent de cette IA reçoit « termine seulement ce que tu fais, écris ta passation avec
  l'outil noter, puis arrête-toi » ; une demi-minute de calme après, il est mis en veille. La
  personne est prévenue une fois par IA. Un message pour lui est gardé sans le réveiller. Une
  minute après l'heure de retour du quota, il est réveillé, reprend depuis sa passation et
  reçoit les messages gardés. Un agent qui attend une réponse n'est pas mis en pause.
  `PUT /api/settings/quota` (`{ "percent": 90 }`) change le seuil.
- En cas de refus, Polyagent lit aussi la notification `StopFailure` de Claude Code. Il
  reconnaît notamment « You've hit your 5-hour limit » et ignore une erreur 429 générique.
- Une limite ne compte que si elle arrive après un message reçu par l'IA depuis son lancement (ligne tapée par Polyagent, ou hook `UserPromptSubmit`) : une IA reprise réaffiche sa conversation, anciennes limites comprises. Elle ne compte aussi que si l'IA s'est arrêtée après l'avoir écrite. Choisir une IA à la main lève sa marque « sans quota ». L'IA est alors marquée
  sans quota pour tout le serveur jusqu'à l'heure lue (une heure si le message n'en donne pas),
  et l'IA suivante de la liste du rôle (Réglages > IA), sinon toute autre IA prête, prend le
  relais. Sans secours, l'agent attend le premier retour de quota.
- Pour une bascule manuelle, l’IA rédige sa passation si elle répond. Lors d’une bascule
  automatique, Polyagent prépare la passation sans consommer un tour supplémentaire. Sans passation
  de l’IA, `agent.md` reçoit aussi les derniers échanges de sa conversation (8 000 caractères au
  plus, messages seulement, longs messages raccourcis), lus dans les fichiers de Claude Code ou de
  Codex sur le PC ; rien pour OpenCode. Ce que
  Polyagent sait (branche, commits, fichiers modifiés non commités, build, fin du carnet de
  l'agent) est écrit dans `agent.md` sous « Ta tâche ». Chaque bascule va dans la frise, dans le
  carnet de l'agent et dans `bascules.jsonl` du dossier d'état.
- La nouvelle IA démarre avec son modèle par défaut et le fournisseur retenu.
  API : `POST /api/agents/:id/ia` (`{ ia: 'claude' | 'codex', raison?, agent? }`).

### 4.2 quater Mémoire du projet (ADR-0068)

- Un dossier `memoire/` par projet, dans son dossier d'état (hors du dépôt) : `projet.md` (ce
  que toute IA doit savoir), `agents/<agent>.md` (carnet de chaque agent), `decisions/` et
  `pieges/` (une note par sujet, en-tête `agent`, `ia`, `date`, `statut`, liens `[[...]]`).
  Le dossier s'ouvre tel quel dans Obsidian.
- Les agents, chefs compris, l'écrivent par l'outil MCP `noter` (type `agent`, `decision`,
  `piege`, `projet` ; 4000 caractères au plus) et la lisent par `memoire` (liste, ou une note).
  Rien n'est effacé ni réécrit : chaque note s'ajoute, datée, avec l'agent et son IA.
- Polyagent ajoute au carnet de l'agent chacun de ses comptes rendus au chef et chacune de ses
  passations avant un vidage de contexte. `agent.md` donne à toute IA le chemin de la mémoire.
- API : `POST /api/agents/:id/memoire` (`{ type, titre?, texte }`), `GET
/api/agents/:id/memoire[?fichier=]`.

### 4.3 Build

- Chaque série de modifications (fichiers surveillés par chokidar, regroupées sur 600 ms)
  relance un build.
- Le build tourne sur une copie des sources prise à son démarrage. Un build pendant lequel des
  fichiers ont changé est ignoré, et un nouveau est lancé.
- Statuts : en attente, en cours, réussi, échec, avec les lignes d'erreur extraites de la
  sortie.

### 4.4 Aperçu

- Aperçu « dernière version valide » : sortie du dernier build réussi, servie sur
  `/preview/<agent>/`.
- Aperçu live : un serveur Vite par agent (ports à partir de 5300), derrière le proxy
  `/live/<agent>/`, avec rechargement à chaud. Il ne reçoit que les sources d'un build réussi.
- Les éléments nouveaux sont mis en évidence après chaque mise à jour.
- « Pointer un élément » : un clic dans le rendu ouvre le fichier et la ligne qui l'ont produit.

### 4.5 Schéma

- Chaque fichier de `src/` est un nœud, chaque import relatif une arête, disposés de haut en
  bas (dagre, React Flow).
- L'agent peut déclarer l'architecture prévue dans `architecture.json` à la racine de son
  worktree. Les fichiers prévus mais absents apparaissent « à faire », en pointillés.
- États d'un nœud : à faire, en cours (modifié depuis le dernier build réussi), erreur (cité
  dans les erreurs du build), terminé.
- Un clic sur un nœud ouvre le fichier et encadre ses éléments dans l'aperçu.
- Trois vues : « Projet » (la branche principale, les fichiers que chaque agent ajoute ou
  modifie avec son nom, les fichiers du plan pas encore écrits), « Plan » (les étapes du plan
  validé) et « Agent » (les fichiers d'un agent, ci-dessus).
- Schéma et aperçu s'affichent ou se masquent chacun par son bouton de la barre du haut ; le
  choix et la vue sont gardés dans le navigateur.

### 4.5 bis Plan validé (ADR-0018)

- Le chef de projet publie le plan avec `publier_plan` dès le « oui » : objectif, étapes
  (identifiant, titre, équipe, étapes préalables, fichiers prévus). 30 étapes au plus. Il est
  gardé dans `plan.json` du dossier d'état et envoyé dans l'état du projet.
- Seul le chef de projet le publie (ou un chef d'équipe sans chef de projet). Un nouveau plan
  remplace l'ancien ; « Retirer » l'efface du schéma.
- Un agent est rattaché à une étape (`etape` de `creer_agent`), sinon à celle de son chef.
- État d'une étape, d'après ses agents : à faire, en cours, attend une réponse, erreur,
  prête à fusionner, terminée. Un nouveau plan ouvre le schéma sur la vue Plan.

### 4.5 ter Tableau agile (ADR-0050)

- Un tableau par projet, gardé dans `tableau.json` du dossier d'état, jamais dans le dépôt.
  Colonnes fixes : `backlog`, `todo`, `doing`, `review`, `done`. Sprints facultatifs (objectif,
  date de fin `AAAA-MM-JJ`) ; clore un sprint en sort ses cartes non terminées.
- Carte : titre (200 car.), description, critères d'acceptation (30 au plus, chacun coché ou
  non), équipe, priorité (`haute`, `normale`, `basse`), difficulté (1 à 4), sprint, agents, rang
  dans sa colonne. Une nouvelle carte va dans Backlog ou À faire. Un critère dont le texte reste
  garde sa coche.
- « Terminé » seulement après la fusion de son travail (build vert) et tous ses critères
  cochés ; décocher un critère ramène la carte en revue. Une carte abandonnée quitte le tableau
  et garde son historique.
- API : `GET /api/tableau`, `POST /api/tableau/cartes`, `PATCH`/`GET /api/tableau/cartes/<id>`,
  `POST …/<id>/deplacer` (`colonne`, `rang`), `POST …/<id>/criteres/<critère>` (`coche`),
  `POST …/<id>/abandonner`, `POST /api/tableau/sprints` (`objectif`, `fin`),
  `POST /api/tableau/sprints/<id>/clore`. Chaque changement est envoyé aux pages (`board`).
  Les changements passent un par un.
- Vue « Tableau », à côté de Projet, Plan et Agent dans le panneau du schéma : cinq colonnes,
  une à la fois sur téléphone (sous 700 px). Une carte montre sa priorité, son équipe et ses
  critères cochés ; ouverte, ses critères à cocher, ses agents, les boutons pour la passer à la
  colonne d'avant ou d'après, la monter ou la descendre, la mettre dans le sprint, l'abandonner.
  Nouvelle carte (titre, critères un par ligne) en bas du Backlog ; sprint démarré ou clos en
  haut. Un refus (Terminé avant la fusion) s'affiche au-dessus du tableau.
- « Démarrer » une carte du Backlog ou d'À faire sans agent (`POST …/<id>/demarrer`) : le chef
  de projet la reçoit (titre, description, critères) et propose son plan ; 409 sans chef de
  projet. La carte passe dans À faire. Le plan publié avec `carte` (`publier_plan`, champ
  `card` de `PUT /api/plan`) rattache à la carte chaque agent créé pour une de ses étapes.
- Avancée automatique : En cours dès qu'un de ses agents travaille, a des modifications ou des
  commits ; En revue quand tous ont un build vert et leur travail commité ou fusionné. Jamais en
  arrière, jamais vers Terminé. Quand tous ses agents sont fusionnés, la carte est marquée
  fusionnée : la personne coche ses critères et la passe dans Terminé.
- Outils MCP du chef de projet : `tableau`, `creer_carte`, `proposer_criteres` (il ne coche
  jamais), et `carte` dans `publier_plan`. Une requête qui nomme un agent (`agent`) n'est
  acceptée que du chef de projet.

### 4.5 quater Jira (ADR-0051)

- Réglages > Jira : adresse du site, e-mail (Cloud) ou identifiant (Server avec mot de passe),
  jeton. Gardés dans les réglages locaux comme le jeton GitHub (le jeton dans le trousseau du
  système, ADR-0055) ; le jeton ne revient jamais vers
  la page (seulement ses 4 derniers caractères) et n'est jamais donné aux agents. Un jeton vide
  retire l'accès. `PUT /api/settings/jira`.
- « Tester » (`POST /api/jira/tester`) : Cloud ou Server / Data Center, lu dans
  `/rest/api/2/serverInfo`, le compte du jeton et les projets. Cloud : Basic (e-mail et jeton),
  REST v3, texte ADF ; Server : Bearer (jeton d'accès personnel) ou Basic (identifiant et mot de
  passe), REST v2, texte wiki. Le texte des tickets est converti en Markdown.
- Un 429 attend `Retry-After` (30 s au plus) et réessaie une fois ; 20 s au plus par requête.
- Un projet suit un projet Jira (barre « Jira » du tableau, gardé dans `jira.json` du dossier
  d'état ; `GET`/`PUT /api/jira/projet`, `POST /api/jira/synchroniser`). Ses tickets (500 au
  plus) deviennent des cartes avec leur clé, leur lien et leur statut, lus à l'ouverture puis
  toutes les 2 minutes. Colonne d'après la catégorie du statut (par défaut : à faire → Backlog,
  en cours → En cours, terminé → Terminé), réglable. Une carte connue prend le titre, la
  description, la priorité et les critères de Jira (un critère qui reste garde sa coche) ; elle
  ne change de colonne que si la catégorie a changé dans Jira. Un ticket terminé dans Jira va
  dans Terminé. Une carte abandonnée ne revient pas. Critères lus dans un champ choisi
  (`customfield_…`), sinon dans la section « Critères d'acceptation » de la description.
- Écritures dans Jira : une carte de Jira dont la colonne ne correspond plus à la catégorie de
  son statut propose une transition (la première que son workflow offre vers cette catégorie) ;
  une carte terminée après une fusion de Polyagent propose un commentaire de fin (travail
  fusionné, build vert, critères, agents), en ADF sur Cloud, en wiki sur Server. Par défaut, la
  carte montre « À écrire dans Jira » avec « Envoyer à Jira » et « Ignorer »
  (`POST …/<id>/jira/envoyer`, `…/jira/ignorer`) ; avec « Écrire dans Jira sans me demander »
  (`autoWrite`), elles partent seules. Polyagent ne supprime jamais un ticket.

### 4.6 Éditeur

- Les fichiers s'ouvrent dans Monaco (l'éditeur de VS Code), chargé seulement à la première
  ouverture d'un fichier.
- Enregistrement par bouton ou Ctrl+S dans le worktree de l'agent. La modification passe par le
  même build que celles de l'agent.
- Lecture seule pendant le replay.

### 4.7 Boucle de correction

- Quand un build reste en échec pendant 2,5 s (`FEEDBACK_DELAY_MS`), ses erreurs sont tapées
  dans le terminal de l'agent, en une ligne préfixée par `[Multi-IDE]`.
- Le message n'est envoyé que si un programme tourne au premier plan dans le terminal (l'IA),
  jamais dans un shell nu où il serait exécuté comme une commande.
- Une fois par erreur différente, au plus 3 fois d'affilée sans build réussi, puis l'IDE
  s'arrête et l'indique. Case « Auto-correction » pour couper ce renvoi.
- Avant de s'arrêter, un agent dont le modèle est dans l'échelle (les modèles de Réglages par
  difficulté, du niveau 1 au 4, sans doublon : `haiku → sonnet → opus` par défaut) passe au
  modèle du dessus et reçoit de nouveau ses 3 essais. Claude Code est relancé sur sa
  conversation avec `--continue --model` quand il est au repos (60 s d'attente au plus), jamais par
  `/model`, qui enregistrerait le modèle comme défaut de tous les futurs Claude Code. Cela vaut aussi
  quand l'erreur est identique, mais seulement après un nouveau build de l'agent depuis le
  dernier message. L'arrêt n'arrive qu'à `opus`, ou pour un modèle hors de l'échelle.
- Modèles coûteux (ADR-0069) : un agent toujours rouge au plus haut de l'échelle demande le
  modèle de pointe (le moins cher des modèles plus chers que le niveau 4, `fable` par défaut), et
  une fois le budget du jour dépassé, monter au niveau 4 demande aussi le « oui » de la personne.
  De même à la création : un chef peut donner `modele` (et `ia`) avec `raison_modele` dans
  `creer_agent`. Plus fort que la grille de sa difficulté, il est pris et la personne est
  prévenue par le directeur (sinon par une annonce) ; un modèle de pointe, ou le niveau 4 passé le
  budget, attend son « oui » et l'agent part avec le modèle de la grille (le niveau 3 passé le
  budget). Les demandes sont dans le bouton « Modèles à valider » (`GET /api/modeles/a-valider`,
  `POST /api/modeles/a-valider/<id>/oui|non`) ; la réponse est dite au directeur. Un « oui » fait
  passer l'agent au modèle, avec de nouveaux essais s'il avait abandonné sur un build rouge.
- IA permises (ADR-0069, étape 3, Réglages > Projet) : un projet, ou un rôle de ce projet, peut
  être limité à certaines IA de « Mes IA » (`state/ia-permises.json`, hors du dépôt ;
  `GET`/`PUT /api/ia-permises`). Avec les deux, un agent du rôle n'a que les IA des deux listes.
  Ni la création (commande tapée refusée, `ia` hors liste refusée), ni le choix d'un chef, ni la
  bascule sur limite, ni le changement d'IA n'en sortent ; un shell sans IA reste possible. Sans
  IA permise prête, rien n'est créé et une annonce le dit ; sur une limite, l'agent attend son
  quota. Les agents déjà lancés gardent leur IA : l'écran liste ceux qui sont hors des IA
  permises.

- Après un build réussi, si le projet de l'agent a un script `test` (`npm test`), les tests sont
  lancés dans la même copie, 2 minutes au plus. Des tests en échec ne font pas échouer le build :
  l'aperçu se met à jour. Mais ils comptent comme un build rouge pour cette boucle : leurs erreurs
  sont tapées (« Les tests échouent. Corrige ces erreurs : … »), avec les mêmes essais et la même
  escalade de modèle. Des tests qui passent remettent les essais à zéro.

### 4.8 Fusion et push

- « Fusionner » fusionne d'abord `main` dans la branche de l'agent. En cas de conflit, la
  fusion reste en cours, l'agent reçoit la liste des fichiers en conflit, et un nouveau
  « Fusionner » termine une fois les marqueurs résolus et le build vert. `main` avance ensuite
  en fast-forward.
- Bouton `main · N` : adresse du dépôt distant (GitHub, GitLab…) et push de `main`, avec le
  nombre de commits à pousser. Le jeton GitHub des réglages (sinon `MULTI_IDE_GIT_TOKEN`) est
  envoyé en en-tête HTTP, à github.com seulement, jamais écrit dans la config git ni affiché.
- Création d'un agent : la fenêtre se ferme dès que son worktree existe ; une carte suit
  chaque agent en création (copie du projet, premier build, démarrage de l'IA) par équipe,
  avec sa fonction.

### 4.9 Historique et replay

- Chaque étape est un commit git sur une ref privée `refs/multi-ide/history/<agent>` dont
  l'arbre est la copie exacte des sources construites.
- La sortie des builds réussis est gardée dans `.workspaces/state/history/<agent>/<n>/dist`.
- Bouton « Historique » : timeline cliquable, lecture automatique, et schéma, fichiers et
  aperçu tels qu'ils étaient à l'étape choisie.

### 4.10 Commande vocale

- Bouton « Voix ». Toucher « Parler » une fois : écoute jusqu'à 1,3 s de silence (8 s sans
  aucun mot), puis envoi. Maintenir le bouton : envoi au relâchement. Barre d'espace maintenue
  hors des champs de texte, terminaux, éditeur et fenêtres : comme le bouton maintenu, et ouvre
  le panneau. La transcription s'affiche pendant qu'on parle. On peut aussi écrire la commande.
- Case « Dis Polyagent » (retenue dans le navigateur, désactivée par défaut) : reconnaissance
  continue relancée seule ; seule la phrase qui suit le mot d'éveil est envoyée, le mot seul
  arme l'écoute de la phrase suivante pendant 8 s. Après une demande de confirmation, une phrase
  de quatre mots au plus est prise comme réponse pendant 8 s. Ce que l'IDE lit à voix haute est
  ignoré (ADR 0012).
- Reconnaissance par le navigateur (Web Speech API, `fr-FR` : Chrome, Edge, Safari). Réponse
  affichée et lue à voix haute (`speechSynthesis`), désactivable.
- Commandes : aide, état d'un agent ou de tous, création d'un agent (IA et tâche dites dans la
  phrase), commit, relance du build, « montre-moi le nœud X », fusion, push, annulation des
  modifications, suppression d'un agent.
- Fusion, push, annulation et suppression demandent un « oui » ou un « non », valable 60 s.
- Un agent se désigne par son numéro, un ordinal, son nom, ou pas du tout (agent affiché). Un
  numéro qui n'existe pas est refusé.

### 4.10 ter Vérifications déclarées (ADR-0042)

- Réglages > Projet > Vérifications du projet : nom, commande, dossier, fichiers concernés (motif
  relatif, `backend/**`), durée maximale, poids (légère : sur ce PC ; lourde : intégration
  continue). Gardées dans `verifications.json` du dossier d'état, jamais dans le dépôt
  (`GET`/`PUT /api/project/verifications`).
- La commande ne passe pas par un shell : programme et arguments séparés, refus des guillemets et
  des caractères du shell (`&&`, `|`, `$`, `;`…). Dossier et motif restent dans le projet.
- Proposées d'après le projet, à la racine et un dossier plus bas : `mvn -B test` (`pom.xml`),
  `./gradlew test`, scripts `typecheck`, `lint`, `test` d'un `package.json` (pnpm, yarn ou npm).
  Rien n'est enregistré sans « Reprendre les propositions » puis « Enregistrer ».
- Exécution : une vérification légère tourne après une modification d'un fichier de son motif
  (dépendances, `.git`, `target`, `build`, `dist` exclus), sur une copie figée de son dossier
  (`<sortie de l'agent>/checks/<id>`), sans shell (sous Windows, cmd.exe lance les `.cmd` comme
  `mvn` : `%` et `^` sont refusés aussi), une seule à la fois pour tout le projet, arrêtée à sa
  durée maximale (rouge). Une vérification lourde ne tourne pas sur le poste.
- Un badge par vérification à côté du badge de build (« Tests Java… » pendant qu'elle tourne).
  Rouge : ses erreurs sous le terminal, et envoyées à l'agent comme des tests rouges (ADR 0005 :
  « La vérification « Tests Java » échoue », mêmes essais, modèle plus fort). Elle ne bloque ni
  l'aperçu ni le commit. Le build du front et ses tests passent avant elle.
- Autonomie (ADR 0085) : `POST /api/project/autonomie` (`{enabled}`), refusé sans directeur, sans
  carte à faire ou budget du jour atteint. Le directeur répond alors aux agents avec `decider_seul`
  (`POST /api/agents/<id>/decider`) ; le serveur refuse les sujets réservés à la personne, fige les
  cartes et garde le journal (`state/autonomie.json`). Éteinte au redémarrage.
- Autonomie avec les cartes du directeur (ADR 0089) : même route avec `objectif` (`{but, criteres}`,
  un critère de fin au moins, dix au plus) ; le tableau peut être vide. Le directeur crée ses cartes
  avec `creer_cartes_autonomie` (`POST /api/project/autonomie/cartes`), toutes ou aucune : critère de
  fin et critères d'acceptation obligatoires, dix cartes ouvertes au plus sur le tableau, titre déjà
  retiré refusé. Un sujet réservé va dans le brouillon. La carte garde `director.criterion`. Arrêt
  en plus : deux vagues de cartes de suite sans qu'aucune avance.
- Limite de l'autonomie (ADR 0097) : même route avec `limite` (`{unite: 'jetons' | 'heures', valeur}`,
  plus grande que zéro), rendue dans `autonomyLimit`. Atteinte, elle arrête l'autonomie.
- Mode auto (ADR 0038) : une commande demandée par un agent, égale mot pour mot à une
  vérification légère déclarée (`mvn -B test`), reçoit « oui, cette fois » comme les commandes de
  la liste. Un mot de plus ou de moins, ou une vérification lourde : la personne répond.
- Un critère d'une carte peut porter une vérification légère (`{ text, verification }`, liste
  « Cochée par… » sous le critère) : coché quand elle passe chez un agent de la carte, décoché
  quand elle échoue (une carte terminée revient en revue). Un critère édité en texte simple garde
  sa vérification ; `verification: null` la retire.

### 4.10 bis Thèmes (ADR-0054)

- Réglages > Apparence : Système (suit le réglage clair ou sombre de l'appareil),
  Sombre (par défaut, ADR-0093), Clair, Coloré (fond clair lilas, accents vifs, dégradé discret), Contraste élevé. Retenu par le navigateur (`polyagent:theme`), appliqué avant le
  premier affichage. Le terminal (couleurs ANSI) et l'éditeur (Monaco) suivent le thème.

### 4.10 quater Intégration continue des branches (ADR-0044)

- Réglages > Projet > « Vérifier les branches des agents en intégration continue » : éteint par
  défaut, gardé dans `integration.json` du dossier d'état (`GET`/`POST /api/project/ci`). Grisé
  sans dépôt distant sur GitHub. Le texte dit que le code des branches d'agents quitte le poste.
- Activé : quand un agent a fini (commits, rien de modifié depuis, build et vérifications
  légères verts, IA au repos), sa branche `agent/<nom>` est poussée (`--force-with-lease`), une
  fois par commit. Jamais la branche de base.
- Les check runs et statuts du commit sont lus par l'API GitHub toutes les minutes tant qu'une
  vérification tourne ; pas de webhook. Aucune vérification après 5 lectures : « Pas de CI »,
  avec la question du flux d'intégration continue.
- Badge à côté du build : « CI en cours », « CI verte », « CI rouge » (lien vers la première
  vérification en échec, noms au survol), « Pas de CI », « CI : erreur » (push ou lecture refusés).
- CI rouge : renvoyée à l'agent en une ligne (« L’intégration continue échoue sur ta branche »,
  le commit et les vérifications en échec avec leur lien), mêmes essais et même escalade que le
  build (ADR 0005) ; un nouveau push compte comme un nouvel essai. Verte : la série d'essais
  s'arrête.
- « Branche prête » (attention, carte en revue) demande alors build et vérifications légères
  verts, et CI verte ; un projet dont les commits n'ont aucune vérification (« Pas de CI ») n'est
  pas bloqué. « CI : erreur » remonte à la personne. La fusion reste son geste.

### 4.10 quinquies Garde-fous des agents (ADR-0056, temps 1)

- Le terminal d'un agent ne reçoit aucun jeton du serveur (`MULTI_IDE_GIT_TOKEN`, `GH_TOKEN`,
  `GITHUB_TOKEN`, `OPENAI_API_KEY`, `OPENLEGI_TOKEN`, jetons Jira, npm, AWS) ; son fournisseur
  (ADR 0036) rajoute seulement ce qu'il demande.
- Le fichier `--settings` de Claude Code (avec les hooks de l'ADR 0048, hors dépôt) refuse :
  `git push`, `git remote add|set-url|remove|rm`, `git config --global`, `git credential`, `gh`,
  `rm -rf /`, `~`, `..`, `$HOME` ; la lecture et l'écriture des fichiers de secrets (`.env`,
  `.npmrc`, `.netrc`, `.git-credentials`, clés, `~/.ssh`, `~/.aws`, `~/.config/gh`). Le mode
  « bypass permissions » ne peut pas s'activer. Une règle « deny » l'emporte sur celles du projet.
- La consigne de chaque membre le lui dit : travailler dans son dossier, Polyagent pousse et
  fusionne pour lui.
- Limite : une commande Bash qui lit un fichier (`cat .env`) n'est pas couverte par les règles
  de lecture ; c'est le rôle du conteneur (temps 2, à venir).

### 4.10 sexies Où part le temps (ADR-0045)

- Chaque changement d'état d'un agent s'écrit dans `temps.jsonl` du dossier d'état : agent,
  nom, état, heure ; jamais de question ni de code. États : travaille, attend-personne,
  attend-terminal, rouge, prete, repos, veille, fusionnee, fin (agent supprimé).
- Une tâche va du premier état à la fusion : temps de travail, attente de la personne, attente
  d'un terminal, temps en rouge, délai entre « prête » et la fusion (la veille d'une branche
  prête compte dans ce délai).
- Par jour (heure locale, coupé à minuit) : part du temps actif passée à attendre la personne,
  délai médian avant fusion, tâches fusionnées. Attentes en cours, la plus ancienne en premier.
  `GET /api/temps`.
- Réglages > Temps : attentes en cours (la plus ancienne en premier), tableau par jour (attente de
  vous, délai médian avant fusion, fusionnées), les 15 dernières tâches. Rafraîchi toutes les
  30 s.
- Outil `temps` du directeur (serveur MCP `polyagent`) : les mêmes chiffres sur 7 jours et les
  attentes, pour un projet ou tous.
- Pas relevés : les jetons pondérés par tâche (voir Réglages > Coûts, par agent).

### 4.10 septies Questions avec réponse proposée (ADR-0046)

- `poser_question` reçoit `defaut` (la réponse que l'agent donnerait, 200 caractères) et `raison`
  (une phrase). Rien ne se valide seul : la question attend la personne.
- Jamais de proposition pour une fusion, un push, une dépense, des données personnelles ou une
  suppression (mots de la question ou de la réponse) : l'outil le dit à l'agent.
- Bouton « À valider (n) » dans l'en-tête, quand une question attend : les questions de tous les
  projets, la plus ancienne en premier, avec la proposition et sa raison. « Accepter » tape
  « Réponse de la personne : … » chez l'agent ; plusieurs se cochent, un récapitulatif précède
  l'envoi. `GET /api/a-valider`, `POST /api/a-valider/accepter`.
- À la voix : « accepte les propositions » lit le récapitulatif du projet et attend « oui ».
- Pendant l'attente, l'agent avance ce qui ne dépend pas de la réponse (dit par l'outil).

### 4.11 Mobile

- Une seule colonne : panneau schéma et aperçu, puis terminaux empilés. Le zoom au survol est
  masqué sur écran tactile.
- Application installable (ADR-0053) : manifeste avec icônes PNG 192 et 512 px et une icône
  « maskable » (dessinées par `scripts/icones.mjs`), icône 180 px pour iOS. Avec la page
  compilée, en HTTPS ou sur le PC lui-même, un service worker (`sw.js`) garde la page et ses
  fichiers statiques, jamais `/api`, `/ws`, les aperçus ni l'appairage ; hors ligne, la page
  gardée s'ouvre, ou « Polyagent est injoignable ». En `http://` sur le Wi-Fi, pas de service
  worker : un simple raccourci.
- De partout en HTTPS par Tailscale (ADR-0053, guide [`telephone-tailscale.md`](telephone-tailscale.md)) :
  Réglages > Téléphone lit `tailscale status --json` (installé, connecté, nom `…ts.net`) et
  « Publier Polyagent dans Tailscale » lance `tailscale serve --bg http://127.0.0.1:<port>` (jamais
  Funnel). Une requête qui arrive par un nom `*.ts.net` ou avec les en-têtes de Tailscale n'est
  jamais prise pour une requête du PC : elle doit porter le cookie d'un appareil appairé, posé
  avec `Secure`. Le QR code d'appairage pointe d'abord vers l'adresse HTTPS. Cette adresse n'est proposée que
  si `tailscale serve status --json` la fait mener à ce Polyagent : si rien n'y est publié, ou si
  elle mène à un autre programme (un serveur de développement sur 5173, le téléphone reçoit 502),
  la page le dit et demande de publier.
- Notifications (ADR-0053) : la cloche de la barre du haut, sur la page compilée en HTTPS ou sur
  le PC, abonne l'appareil (`GET /api/notifications`, `POST`/`DELETE
/api/notifications/abonnement`, appareil appairé ou PC seulement). Quand un agent passe en
  attente, chaque appareil abonné et encore appairé reçoit « Polyagent : <agent> vous attend »,
  une fois par attente, même quand l'application est au premier plan (Safari sur iPhone retire
  l'abonnement d'une page qui reçoit sans afficher) ; la toucher ouvre Polyagent
  sur cet agent. Clés VAPID créées et gardées dans `notifications.json` du dossier de données ;
  le message passe par le service de notifications du navigateur (Google, Apple).

## 5. Architecture

```
navigateur (React)                         serveur (Node 22)
 ├─ grille xterm.js  ── WS /ws/terminals ──> TerminalManager (node-pty)
 ├─ panneaux agents  ── WS /ws/events   ──> Orchestrator ── WorkspaceManager (git worktree)
 ├─ schéma, éditeur  ── REST /api/...   ──>   │            ├─ BuildRunner (chokidar, copie)
 ├─ aperçu (iframe)  ── /preview /live /replay │            ├─ LiveManager (Vite par agent)
 └─ voix (Web Speech) ── POST /api/voice ──> VoiceAssistant  └─ History (refs git)
```

- Monorepo pnpm : `packages/shared` (types du protocole), `packages/server`, `packages/client`.
- Le serveur garde l'état des agents en mémoire et dans `.workspaces/state/agents.json`.
- Chaque changement d'état est poussé à tous les navigateurs ouverts par `/ws/events`.

## 6. Interface HTTP et WebSocket

| Méthode et chemin                                              | Rôle                                            |
| -------------------------------------------------------------- | ----------------------------------------------- |
| `GET /api/health`                                              | le serveur répond                               |
| `GET/POST /api/terminals`, `DELETE …/:id`                      | terminaux libres                                |
| `GET /api/shells`                                              | types de terminaux disponibles                  |
| `WS /ws/terminals/:id`                                         | entrée, sortie, redimensionnement d'un terminal |
| `WS /ws/events`                                                | état du projet et des agents                    |
| `GET /api/project`                                             | état du projet                                  |
| `POST /api/project/remote`, `/api/project/push`                | dépôt distant et push de `main`                 |
| `GET/POST /api/agents`, `GET/DELETE …/:id`                     | agents                                          |
| `GET …/:id/diff`, `POST …/commit`, `…/discard`                 | diff, commit, annulation                        |
| `POST …/:id/build`, `…/merge`, `…/feedback`                    | build, fusion, auto-correction                  |
| `GET …/:id/graph`, `GET/PUT …/:id/file`                        | schéma, lecture et écriture d'un fichier        |
| `GET /api/project/graph`                                       | schéma de tout le projet (vue Projet)           |
| `GET /api/project/partition`                                   | étapes du projet, pour rejouer sa musique       |
| `PUT/DELETE /api/plan`                                         | publie ou retire le plan validé                 |
| `GET …/:id/history`, `…/history/:n/graph`, `…/history/:n/file` | historique et état à une étape                  |
| `GET /preview/:id/`, `/live/:id/`, `/replay/:id/:n/`           | aperçus                                         |
| `GET /api/roles`, `PUT /api/teams`                             | rôles et équipes, équipes du projet             |
| `POST /api/agents/:id/message`                                 | tape un message dans le terminal de l'agent     |
| `POST /api/voice`                                              | interprète une commande vocale ou écrite        |
| `POST /api/voice/transcribe`                                   | texte d'un enregistrement, par Whisper          |

Les types exacts sont dans `packages/shared/src/protocol.ts`.

Détail des corps de requête et des messages :

- `GET /api/terminals`, `POST /api/terminals` (`{ cols, rows, cwd, title, shell }`), `DELETE /api/terminals/:id`
- `GET /api/shells` : terminaux disponibles (PowerShell, Git Bash… sous Windows) et celui par défaut
- `WS /ws/terminals/:id`
  - client vers serveur : `{ type: "input", data }`, `{ type: "resize", cols, rows }`
  - serveur vers client : `{ type: "output", data }`, `{ type: "exit", code }`, `{ type: "error", message }`
- À la (re)connexion, le serveur renvoie les ~100 derniers Ko de sortie du terminal.
- `GET/POST /api/agents` (`{ name, task, command, model, shell, fake }`) ; chaque agent porte
  `activity` (`working`, `waiting` avec la `question`, ou `idle`), `DELETE /api/agents/:id`, `GET /api/agents/:id/diff`,
  `POST /api/agents/:id/commit` (`{ message }`), `/discard`, `/build`
- `GET /preview/:id/` : dernier build réussi de l'agent (`/preview/~<projet>/:id/` nomme le projet ;
  de même pour `/replay/`)
- `/live/:id/` : aperçu live (proxy vers le serveur Vite de l'agent, HMR compris)
- `GET /api/agents/:id/graph` : nœuds (fichiers de `src/`) et arêtes (imports relatifs)
- `GET /api/agents/:id/file?path=` : contenu d'un fichier du worktree de l'agent
- `PUT /api/agents/:id/file` (`{ path, content }`) : enregistre un fichier modifié dans l'IDE
- `POST /api/agents/:id/merge` : fusionne la branche de l'agent dans `main`
- `POST /api/agents/:id/feedback` (`{ enabled }`) : renvoi automatique des erreurs à l'agent
- `POST /api/project/remote` (`{ url }`), `POST /api/project/push`
- `GET /api/agents/:id/history`, `GET /api/agents/:id/history/:n/graph`,
  `GET /api/agents/:id/history/:n/file?path=` : étapes enregistrées et état à chaque étape
- `GET /api/project/partition` : `{ players: [{ name, role }], steps: [{ at, who, lines, green }] }`,
  180 étapes au plus, 3 lignes de code au plus par étape, jamais celles d'un fichier de secrets
- `GET /replay/:id/:n/` : version construite à l'étape `n` (builds réussis)
- `GET /api/roles` : rôles et équipes (ceux de Polyagent et du `.polyagent/` du projet), et
  les équipes choisies pour le projet ; `?agent=<id>` ne donne que ce que ce chef dirige
- `PUT /api/teams` : choisit les équipes du projet (`{ "selected": ["dev", "design"] }`)
- `POST /api/agents/:id/message` (`{ text }`) : tape un message dans le terminal de l'agent, si
  une IA y tourne
- `POST /api/voice/transcribe` (corps : l'enregistrement, `Content-Type: audio/…`, 10 Mo au
  plus) : le texte (`{ text }`) par le Whisper choisi dans Réglages > Voix (ADR-0070), local ou
  OpenAI, avec les noms des agents en invite. 501 quand le navigateur écoute.
- `POST /api/voice` (`{ text, agentId? }`) : par défaut, envoie le texte au directeur quand il
  tourne (`intent: 'director'`, `silent: true`, ADR-0071 ; « commande : … » et le réglage
  `director: false` passent outre) ; sinon interprète une commande, renvoie
  `{ intent, reply, confirmation?, focus?, ok }`. Ce que le directeur dit ensuite avec `parler`
  pendant 10 min porte `conversation: true` dans l'événement `announce`
- `WS /ws/events` : état du projet et des agents (snapshot puis mises à jour)

## 7. Limites connues

- Un seul utilisateur, sur sa machine (plusieurs projets ouverts en onglets). Le serveur
  n'écoute que sur `127.0.0.1` ; un téléphone appairé le joint par Tailscale (ADR-0053).
- Les terminaux sont de vrais shells avec les droits de l'utilisateur : des garde-fous
  (ADR-0056), pas de bac à sable.
- Le build automatique et l'aperçu sont ceux d'un front Node (npm). Un backend (Java avec
  Maven…) se vérifie par les vérifications déclarées du projet (ADR-0042).
- L'aperçu intégré est un bac à sable : il ne joint pas le backend du projet. « Ouvrir dans un
  onglet » le permet.
- Les outils des chefs ne marchent qu'avec Claude Code (`--mcp-config`).
- Hors Claude Code (ADR-0048), l'attente d'une réponse est devinée dans la sortie du terminal :
  une question posée autrement que les formes connues n'allume pas le rouge.
- Utilisé sous Windows, vérifié sous Linux par la CI et le script d'installation. macOS
  jamais essayé.
- Reconnaissance vocale absente de Firefox (la commande écrite reste possible).
- L'intégration continue (`.github/workflows/verifications.yml`) tourne sous Linux seulement. Sous Windows, `docker compose run --rm --build verifications` donne le même résultat.

## 8. Hors périmètre du prototype

Multi-utilisateur, comptes, hébergement cloud, autres langages côté build, extensions tierces,
débogueur. Voir [`roadmap.md`](roadmap.md).

## 9. Prévu (ADR proposées, non mises en œuvre)

Ce qui suit décrit le comportement attendu des priorités de la [vision](vision.md). Une partie
passe dans la section 4 quand elle est faite.

### 9.1 Jira, suite (ADR-0051)

- Jeton chiffré par le trousseau du système quand il existe.

### 9.2 Équipes métier (ADR-0052)

- Référentiel `docs/metier/` du projet : `glossaire.md`, `regles.md`, `decisions.md`. Chaque
  décision a une équipe, une source et un statut ; sans source, elle reste « à valider ».
- Les équipes métier écrivent les critères d'acceptation des cartes à partir des décisions
  validées ; les développeurs lisent le référentiel et signalent un désaccord à leur chef.
- Le directeur présente à la personne les décisions à valider ; la vue « Métier » montre celles
  validées (ADR-0081).
- Une correction de la personne part au coach de compétences de l'équipe, et le banc d'essai
  compare la nouvelle fiche à l'ancienne.
