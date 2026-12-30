# Runbook

Comment installer, lancer, surveiller et dépanner Polyagent sur une machine. Pour tester les
fonctions une par une, voir [`installation.md`](installation.md).

## Installer

Prérequis :

- Node.js 22 ou plus récent, et git.
- pnpm 10 : `corepack enable` (fourni avec Node), ou `npm install -g pnpm@10` sous Windows.
- Sous Linux seulement : une chaîne de compilation C++ pour `node-pty` (`build-essential` et
  `python3`). macOS et Windows utilisent les binaires fournis avec `node-pty`.
- Sous Windows : les terminaux sont des PowerShell ; autoriser les scripts locaux une fois avec
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Étapes détaillées :
  [`installation.md`](installation.md).
- Pour de vraies IA : leurs CLI installées et connectées sur cette machine (`claude`, `codex`,
  `gemini`, `aider`). Les agents factices n'ont besoin de rien.

```bash
git clone https://github.com/Aloune04/polyagent.git
cd polyagent
pnpm install
```

## Lancer et arrêter

```bash
pnpm dev
```

Ouvrir http://localhost:5173. Ou bien `pnpm demarrer --projet C:/projets/mon-projet` :
même chose, puis il crée le chef de projet et le directeur (onglet Direction, ADR-0029) s'il
n'y en a pas et ouvre la page (options :
`pnpm demarrer --aide`). Les onglets ouverts à l'arrêt, Direction comprise, reviennent
(« onglets rouverts : … ») ; seul l'onglet devant fait tourner ses aperçus (ADR-0027).
`pnpm demarrer` sert la page compilée depuis le serveur, sur
http://localhost:4000 (ADR-0023) : au premier lancement après une mise à jour, il la
reconstruit (« préparation de la page… », une dizaine de secondes). `pnpm demarrer --dev`
garde le client Vite sur le port 5173, pour modifier Polyagent. Le terminal qui lance
`pnpm dev` affiche les journaux, préfixés par `[server]` et `[client]`. Au premier lancement, le serveur copie le projet de démo et
installe ses dépendances (`Préparation du projet…` en haut de la page, une à deux minutes).

Arrêter : Ctrl+C dans ce terminal. Le serveur ferme les terminaux des agents ; leurs fichiers
et leurs branches restent sur le disque.

Vérifier que le serveur répond : `curl http://127.0.0.1:4000/api/health`.

## Où sont les données

Tout est dans `.workspaces/` (ignoré par git), sauf si `MULTI_IDE_DATA` indique un autre
dossier.

| Dossier                           | Contenu                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------- |
| `project/`                        | le dépôt git de base, branche `main`, et `node_modules`                                 |
| `agents/<agent>/`                 | le worktree de chaque agent (branche `agent/<agent>`)                                   |
| `state/agents.json`               | nom, tâche et commande de chaque agent                                                  |
| `state/builds/<agent>/`           | copie figée des sources et sortie du dernier build                                      |
| `state/live/<agent>/`             | sources servies par l'aperçu live                                                       |
| `state/history/<agent>/<n>/`      | sortie des builds réussis, pour le replay                                               |
| `depots/<nom>/`                   | worktrees et état d'un dépôt ouvert depuis les réglages                                 |
| `reglages.json`                   | projet ouvert, projets récents, réglages ; les jetons sont dans le trousseau (ADR 0055) |
| `state/tableau.json`              | cartes du tableau agile (ADR 0050)                                                      |
| `state/preparation.json`          | script de préparation du dossier d'un agent (ADR 0049)                                  |
| `state/verifications.json`        | vérifications déclarées du projet (ADR 0042)                                            |
| `state/temps.jsonl`               | changements d'état des agents, sans contenu (ADR 0045)                                  |
| `state/integration.json`          | intégration continue des branches d'agents, activée ou non (ADR 0044)                   |
| `state/corrections-metier.json`   | refus de décisions métier gardés sans coach (ADR 0052)                                  |
| `state/decisions-presentees.json` | décisions métier déjà présentées à la personne (ADR 0081)                               |
| `state/reprise.json`              | agents interrompus et messages gardés, remis après un redémarrage                       |
| `state/questions.json`            | questions et comptes rendus des agents                                                  |
| `state/ia-permises.json`          | IA de « Mes IA » permises au projet ou à un rôle (ADR 0069)                             |
| `appareils.json`                  | appareils appairés (ADR 0034)                                                           |
| `notifications.json`              | clés VAPID et abonnements aux notifications (ADR 0053)                                  |
| `permissions-modeles.json`        | modèles coûteux en attente du « oui » de la personne (ADR 0069)                         |
| `e2e/`                            | espace séparé des tests de bout en bout                                                 |

Un dépôt ouvert depuis « Réglages » (ou par `MULTI_IDE_PROJECT`) reste à sa place ; ses
worktrees et son état sont rangés dans `.workspaces/depots/<nom du dépôt>/` (`<nom>-<empreinte>`
si un autre dépôt du même nom y est déjà). `reglages.json` n'est lisible que par son
propriétaire : le supprimer rouvre la démo. Les jetons et clés sont dans le trousseau du système
(Gestionnaire d'identification de Windows, entrées « Polyagent ») ; sans trousseau (Docker), ils
restent dans ce fichier (ADR 0055). `POLYAGENT_TROUSSEAU=non` les y garde.

Le travail qui compte est dans le dépôt git `project/` (branches `main` et `agent/*`, refs
`refs/multi-ide/history/*`). Pour le sauvegarder : configurer un dépôt distant avec le bouton
`main · N` et pousser, ou copier tout `.workspaces/`.

## Réglages

| Variable                     | Défaut                                     | Rôle                                                                                                                                |
| ---------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                       | 4000                                       | port du serveur (sinon `SERVER_PORT` : un seul des deux suffit)                                                                     |
| `CLIENT_PORT`                | 5173                                       | port de l'interface                                                                                                                 |
| `SERVER_PORT`                | 4000                                       | serveur vers lequel l'interface redirige l'API (sinon `PORT`)                                                                       |
| `HOST`                       | `127.0.0.1`                                | adresse d'écoute ; `0.0.0.0` (`--reseau`) : appareils appairés seulement (ADR-0034)                                                 |
| `MULTI_IDE_DATA`             | `.workspaces`                              | dossier des données et des réglages                                                                                                 |
| `MULTI_IDE_HOME`             |                                            | état du projet donné au lancement                                                                                                   |
| `MULTI_IDE_FOLDER`           | dossier parent                             | où « Réglages » clone et crée les projets                                                                                           |
| `MULTI_IDE_TEMPLATE`         | `templates/demo-app`                       | projet copié au premier lancement                                                                                                   |
| `MULTI_IDE_PROJECT`          |                                            | dépôt existant à ouvrir à la place du modèle                                                                                        |
| `POLYAGENT_ACCUEIL`          | `oui`                                      | `non` : sans projet donné, rouvre le dernier projet et ses onglets au lieu de l'écran d'accueil (ADR-0060)                          |
| `POLYAGENT_TESTS_PARALLELES` | 2                                          | campagnes de tests après build à la fois, tous agents et projets confondus                                                          |
| `POLYAGENT_TESTS_DELAI_MS`   | 300000                                     | durée (ms) au-delà de laquelle les tests après build sont arrêtés ; l'agent lit « délai dépassé », pas les lignes des tests réussis |
| `POLYAGENT_INSTALL_HOME`     | `%LOCALAPPDATA%\Polyagent`, `~/.polyagent` | Node et pnpm du script d'installation et du raccourci (ADR-0066)                                                                    |
| `POLYAGENT_BASHRC_AGENTS`    | `non`                                      | `oui` : les terminaux d'agents lisent `~/.bashrc` au lieu du fichier minimal (ADR-0067)                                             |
| `MULTI_IDE_GITHUB_API`       | api.github.com                             | API GitHub (tests)                                                                                                                  |
| `MULTI_IDE_OPENLEGI_URL`     | mcp.openlegi.fr                            | serveurs MCP d'OpenLegi (tests)                                                                                                     |
| `POLYAGENT_VOIX_URL`         |                                            | service de voix Piper (pile Docker, profil `voix`)                                                                                  |
| `POLYAGENT_VOIX_MODELE`      | `fr_FR-siwis-medium`                       | autre voix Piper                                                                                                                    |
| `POLYAGENT_ECOUTE_MODELE`    | `Systran/faster-whisper-small`             | autre modèle Whisper du service de voix (ADR-0070), par exemple `Systran/faster-whisper-medium`, plus juste et plus lent            |
| `MULTI_IDE_APP`              | trouvé seul                                | dossier de l'application web dans ce dépôt                                                                                          |
| `MULTI_IDE_BRANCH`           | branche courante                           | branche de base de ce dépôt                                                                                                         |
| `MAX_TERMINALS`              | 12                                         | terminaux actifs au maximum, agents compris, tant que Réglages > Projet n'en fixe pas                                               |
| `LIVE_FIRST_PORT`            | 5300                                       | premier port des serveurs Vite des agents                                                                                           |
| `FEEDBACK_DELAY_MS`          | 2500                                       | délai avant de renvoyer les erreurs à l'agent                                                                                       |
| `STALL_MS`                   | 120000                                     | arrêt (ms) après lequel un projet s'affiche « à l'arrêt » et le directeur est prévenu                                               |
| `SLEEP_MS`                   | 120000                                     | repos (ms) après lequel un agent, dans tous les onglets, se met en veille, 0 : jamais                                               |
| `COMMAND_NOTICE_MS`          | 1800000                                    | durée (ms) d'une commande dans le terminal d'un agent au repos avant de prévenir son chef                                           |
| `MULTI_IDE_REMOTE`           |                                            | dépôt distant de `main` réglé au démarrage                                                                                          |
| `MULTI_IDE_GIT_TOKEN`        |                                            | jeton utilisé si aucun n'est dans « Réglages »                                                                                      |
| `OPENLEGI_TOKEN`             |                                            | jeton OpenLegi si aucun n'est dans « Réglages »                                                                                     |
| `CONTEXT7_API_KEY`           |                                            | clé Context7 facultative                                                                                                            |
| `EXA_API_KEY`                |                                            | clé Exa facultative                                                                                                                 |

Exemple : `PORT=4500 CLIENT_PORT=5500 pnpm dev`.

## Après un redémarrage

Les agents reviennent avec leurs fichiers, leurs branches et leur historique, et un build est
relancé pour chacun. Leur IA est relancée seule dans leur terminal (ADR-0020) : Claude Code
reprend sa dernière conversation (`--continue`), les autres IA repartent de zéro et reçoivent à
nouveau leur rôle et leur tâche. La commande attend l'invite du shell (jusqu'à 60 secondes) et
est retapée si le shell l'a jetée ; si Claude Code ne retrouve pas sa conversation (« No
conversation found to continue »), il repart sur une conversation neuve, briefée à nouveau
(ADR-0029). Un agent dont l'IA ne démarre toujours pas affiche « … n'a pas démarré » : taper la
commande dans son terminal pour voir l'erreur.

Pour reprendre une autre conversation à la main, taper `/exit` puis `claude -r` dans le
terminal **de l'agent**, jamais dans « + Terminal » : il s'ouvre dans le dossier du projet et
ne voit pas les conversations des agents.

## Incidents courants

**Un agent ne démarre pas, son terminal parle de « trust ».** Claude Code demande s'il peut faire
confiance au dossier, une fois par dépôt. Répondre dans le terminal de l'agent, ou sur la page Idées
pour les agents d'une étude.

**La vue « Métier » est vide.** Elle ne montre que les règles validées (ADR 0081). Celles qui
attendent un accord sont présentées par le directeur, ou par le chef de projet sans directeur : l'un
des deux doit être ouvert.

**`pnpm install` échoue sur `node-pty`.** Sous Linux, la chaîne de compilation C++ manque
(voir Prérequis). Sous macOS ou Windows, vérifier que Node est bien en version 22 (64 bits).
Puis relancer `pnpm install`.

**Windows : « l'exécution de scripts est désactivée sur ce système ».** PowerShell bloque les
scripts de npm, pnpm ou d'une CLI d'IA. Lancer une fois
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, puis rouvrir PowerShell.

**Windows : `corepack enable` échoue avec `EPERM`.** Node est installé dans `Program Files`,
où corepack ne peut pas écrire sans droits d'administrateur. Utiliser
`npm install -g pnpm@10` à la place.

**Windows : « EBUSY: resource busy or locked » en supprimant un agent.** Un programme
utilise encore le dossier de l'agent (`.workspaces/…/agents/<nom>`) : un Git Bash, un éditeur
ou l'Explorateur ouvert dedans. Le fermer : l'IDE efface ce dossier au prochain démarrage. Les
programmes lancés dans le terminal de l'agent sont arrêtés par l'IDE lui-même.

**« address already in use » au lancement.** Un autre programme utilise le port 4000 ou 5173
(souvent un `pnpm dev` déjà ouvert). Le fermer, ou changer les ports (voir Réglages).

**Le bandeau reste sur « Préparation du projet… » ou affiche une erreur.** L'installation des
dépendances du projet de démo a échoué (réseau le plus souvent). Arrêter le serveur, supprimer
`.workspaces/project/node_modules`, relancer : l'installation recommence.

**Un onglet affiche « à l'arrêt », « chef : attend » ou « chef : IA arrêtée ».** Le chef de
projet de cet onglet est bloqué (ADR-0030) : il attend une réponse (répondre dans son terminal,
ou au directeur qui a reçu sa question), son IA n'a pas démarré (taper sa commande dans son
terminal pour voir l'erreur), ou plus personne ne travaille depuis 2 minutes. Dans ce dernier
cas, la ligne du projet dans l'onglet Direction donne le dernier message du chef, et le
directeur a été prévenu si le chef ne lui avait pas rendu compte.

**« Limite de N terminaux actifs atteinte ».** La limite vaut pour tous les onglets ensemble,
Direction comprise. Depuis l'ADR-0031, un agent ne la heurte plus : l'agent au repos depuis le
plus longtemps (jamais un chef de projet ni le directeur) se met en veille pour lui laisser sa
place, et sinon le nouvel agent attend un terminal libre (« Attend un terminal » dans la barre
des agents). L'erreur ne reste possible que pour un terminal simple (« + Terminal ») quand
aucun agent ne peut s'endormir. Fermer des terminaux, supprimer des agents, ou relever la
limite dans Réglages > Projet : elle s'applique tout de suite, réveille les agents en attente et
reste pour les lancements suivants. Chaque agent lance aussi son IA, et un serveur Vite d'aperçu
dans l'onglet devant.

**Un agent est « En veille ».** Son terminal a été libéré (limite atteinte, ou agent
au repos depuis `SLEEP_MS`, 2 minutes). Rien n'est perdu : lui écrire, ou cliquer
« Réveiller » dans son panneau, relance son IA sur sa conversation. Un agent « Attend un
terminal » démarre seul dès qu'une place se libère.

**Un agent au repos ne se met pas en veille.** Son IA a lancé une commande qui tourne encore
(tests, build) : il reste éveillé pour elle (ADR-0041). Au bout de `COMMAND_NOTICE_MS` (30
minutes), son chef est prévenu, rien n'est arrêté. Le bouton de mise en veille de son panneau
l'endort quand même : la commande est alors coupée, et c'est écrit dans son historique, dit à
son chef, puis à lui à son réveil.

**Le build d'un agent reste en échec.** Les erreurs sont dans son panneau. Après 3 messages
sans succès, Polyagent passe l'agent au modèle du dessus (`haiku → sonnet → opus` par défaut,
selon « Réglages ») et lui redonne 3 essais, dès qu'il a relancé un build. Il ne s'arrête et
n'indique l'abandon qu'au dernier modèle, ou pour un modèle hors de cette échelle. Corriger
alors dans l'éditeur (clic sur le nœud, puis Ctrl+S), ou écrire à l'IA dans son terminal.

**Un agent a un build rouge et personne ne lui a rien dit.** Son build échoue sur des fichiers
qu'il n'a pas modifiés, et la branche de base échoue de la même façon (ADR-0043) : dépendances
à installer après une fusion, ou erreur déjà fusionnée. Le chef de projet a reçu les erreurs,
l'agent porte « À valider par la personne ». Corriger la branche de base (souvent `npm install`
dans le dossier du projet), puis relancer le build de l'agent.

**Les tests du projet sont rouges alors que l'aperçu marche.** Après un build réussi, Polyagent
lance `npm test` si le projet a un script `test` (5 minutes au plus, `POLYAGENT_TESTS_DELAI_MS` ; au-delà, les tests
comptent comme échoués). Des tests en échec ne bloquent pas l'aperçu, mais leurs erreurs sont
renvoyées à l'agent comme celles d'un build, avec les mêmes essais et la même escalade. Pour
d'autres tests, les mettre derrière `npm test` : la commande n'est pas réglable.

**Les erreurs ne sont pas envoyées à l'agent.** Causes possibles :

- « Auto-correction » est décochée dans son panneau ;
- aucune IA ne tourne dans son terminal (le texte serait exécuté comme une commande) ;
- l'agent est à une question à menu, ou quelqu'un tape dans son terminal (le message attend,
  puis est abandonné au bout d'une minute) ;
- le build est périmé (les sources ont changé depuis) ou une fusion est en conflit : les
  conflits ont leur propre message ;
- ces mêmes erreurs ont déjà été envoyées : elles ne sont pas renvoyées, sauf après une
  escalade de modèle ;
- les essais sont épuisés et l'agent est au dernier modèle (voir ci-dessus).

Un agent « En veille » est réveillé avant de recevoir le message.

**Le modèle d'un agent n'a pas changé tout de suite.** Pour un agent Claude Code au repos,
Polyagent relance l'IA sur sa conversation (`claude --continue --model X`) : le modèle vaut
pour cette session seulement, et la timeline note « Modèle changé : X (IA relancée) ». Un agent
au travail, ou un changement en lot (Réglages > Coûts), prend le modèle à son prochain
lancement (« Modèle X au prochain lancement »). Polyagent ne tape jamais `/model`, qui
enregistrerait le modèle comme défaut de toutes les futures sessions de Claude Code.

**L'aperçu live reste blanc ou en erreur.** Cliquer « Recharger » dans le panneau d'aperçu.
Si l'erreur persiste, vérifier que les ports à partir de 5300 sont libres ou changer
`LIVE_FIRST_PORT`. L'aperçu « dernière version valide » reste disponible tant qu'un build a
réussi.

**« Fusionner » signale un conflit.** L'agent reçoit la liste des fichiers si son IA tourne.
Sinon, résoudre les marqueurs `<<<<<<<` à la main dans l'éditeur. Quand le build redevient
vert, cliquer à nouveau « Fusionner ».

**Le push échoue (point d'exclamation sur `main · N`).** Ouvrir le bouton pour lire l'erreur.
Pour pousser en https, enregistrer dans « Réglages », onglet GitHub, un jeton qui a le droit
d'écrire sur le dépôt (Contents en « Read and write »). Ne jamais mettre le jeton dans
l'adresse du dépôt.

**Badge « CI : erreur » ou « Pas de CI » (ADR 0044).** Au survol, la raison. Le jeton doit
aussi pouvoir lire « Checks » et « Commit statuses » (Read-only) ; « Pas de CI » : le dépôt n'a
pas de flux d'intégration continue qui tourne sur les branches `agent/…`.

**Un agent se voit refuser `git push`, `gh` ou un `.env` (ADR 0056).** C'est voulu : Polyagent
pousse et fusionne lui-même, et les fichiers de secrets restent hors de portée des agents.

**« GitHub refuse ce jeton ».** Le jeton est faux, expiré ou révoqué : en créer un autre
(lien dans l'onglet GitHub). Si GitHub est injoignable, le jeton est gardé sans nom de compte.

**Le clonage échoue.** Vérifier l'adresse ; pour un dépôt privé, que le jeton enregistré a
accès à ce dépôt. Le dossier de destination ne doit pas exister (ou être vide).

**Un outil MCP manque à un agent.** Réglages, onglet « Outils » : « Il faut uv » veut dire
que Semgrep et arXiv ne peuvent pas démarrer. Installer uv (`winget install astral-sh.uv`
sous Windows), puis recréer l'agent. La première utilisation d'un outil local le télécharge :
compter quelques dizaines de secondes. Dans le terminal de l'agent, `/mcp` montre l'état de
chaque serveur ; Socket peut y demander une connexion la première fois.

**Le micro ne marche pas.** Utiliser Chrome, Edge ou Safari, autoriser le micro pour la page,
et ouvrir l'IDE par `http://localhost` : le navigateur refuse le micro sur une adresse http
autre que localhost. La commande écrite marche partout.

**« … n'est pas un dépôt git » ou « … n'est sur aucune branche ».** Le dossier choisi (ou
`MULTI_IDE_PROJECT`) doit être celui qui contient `.git`, extrait sur une branche
(`git checkout main`). Pour un dossier qui n'est pas encore un dépôt : « Nouveau projet ».
Si le projet du démarrage ne s'ouvre plus, « Choisir un autre projet » dans le bandeau
d'erreur. Sous
Windows, écrire le chemin avec des `/` : `C:/projets/mon-projet`.

**« main n'a pas pu avancer » à la fusion.** Le dossier du dépôt a des modifications non
commitées sur les mêmes fichiers. Les commiter ou les mettre de côté (`git stash`), puis
fusionner à nouveau.

**Dépôt existant : l'application ouverte dans un onglet n'arrive pas à se connecter.** Démarrer
le backend du projet (par exemple `docker compose up -d`). Pour une connexion par
passkey, ouvrir l'IDE par `http://localhost:5173` (pas `127.0.0.1`) et ajouter l'adresse de
l'onglet (`http://localhost:5300`, 5301…) aux origines acceptées par le backend
(la variable d'environnement prévue par ce backend).

**Le terminal d'un agent reste sur le shell, son IA ne démarre pas.** Le panneau de l'agent
l'indique en rouge. Taper `claude --version` (ou le nom de l'IA choisie) dans ce terminal :
« command not found » veut dire que le serveur ne la trouve pas. L'installer
(`npm install -g @anthropic-ai/claude-code` pour Claude Code), relancer `pnpm dev` depuis un
nouveau terminal pour que le `PATH` soit à jour, puis supprimer et recréer l'agent. Ne pas
lancer l'IA à la main dans le terminal d'un chef : elle démarrerait sans ses outils. Un agent
sans rôle de chef attend la fin du premier build du projet avant de lancer son IA.

**Un juriste marque ses références « à vérifier ».** Aucun jeton OpenLegi n'était enregistré
quand il a été créé, ou OpenLegi n'a pas répondu. Enregistrer le jeton dans « Réglages »,
onglet OpenLegi (sources Légifrance et EUR-Lex activées sur openlegi.fr), puis supprimer et
recréer l'agent : sa configuration MCP est écrite à sa création. Les serveurs OpenLegi ne sont
branchés qu'avec Claude Code.

**Un agent servi par DeepSeek (ou Kimi, GLM, Ollama) répond mal ou pas du tout.** Taper
`/status` dans son terminal : l'adresse du fournisseur et le modèle y sont. Une erreur 401 veut
dire une clé fausse : la remplacer dans « Réglages », onglet IA, puis mettre l'agent
en veille et le réveiller. Pour Ollama, vérifier que le modèle est téléchargé (`ollama list`)
et, depuis Docker, donner l'adresse `http://host.docker.internal:11434`.

**Un agent Codex ne démarre pas ou reste sans outils.** Dans « Réglages », onglet IA, Codex doit
être « prêt » : sinon lancer `codex login` dans un terminal. Polyagent écrit pour chaque agent
un profil `polyagent-<projet>-<agent>.config.toml` dans `~/.codex` (ou `CODEX_HOME`) ;
`codex --profile <nom> mcp list` doit montrer le serveur `polyagent`. Le profil est supprimé
avec l'agent ; un profil resté après un arrêt brutal peut être effacé à la main.

**Un agent a changé d'IA tout seul.** Sa frise dit pourquoi (« Limite de Claude Code atteinte…
de retour … »), comme `bascules.jsonl` dans le dossier d'état du projet. Pour revenir à la
première IA une fois le quota revenu : « IA : … » en bas du panneau de l'agent. Le quota d'une
IA n'est pas gardé après un redémarrage du serveur : la prochaine limite le dit de nouveau.

**Les agents se sont mis en veille tout seuls (« Pause de quota » dans leur frise).** Le quota de
leur IA a dépassé le seuil (Réglages > Projet, 90 % par défaut) et aucune autre IA n'était
disponible (ADR-0073). Ils ont écrit leur passation et se réveillent seuls une minute après le
retour du quota. Pour reprendre plus tôt avec une autre IA : l'ajouter dans « Mes IA » ;
« Réveiller » relance l'agent tout de suite sur son IA, quota ou pas.

**Git Bash n'est pas proposé.** Git for Windows n'a pas été trouvé dans `Program Files`, dans
`AppData\Local\Programs` ni dans le `PATH`. L'installer, puis relancer `pnpm dev`.

**Repartir de zéro.** Arrêter le serveur et supprimer `.workspaces/`. Attention : tous les
agents, leurs branches et l'historique non poussés sont perdus.

## Tests

| Commande                      | Durée    | Ce qui est vérifié                                     |
| ----------------------------- | -------- | ------------------------------------------------------ |
| `pnpm lint`, `pnpm typecheck` | secondes | style et types                                         |
| `pnpm test`                   | ~15 s    | serveur : terminaux, agents, build, git, voix          |
| `pnpm test:e2e`               | ~3 min   | parcours complets dans Chromium (ordinateur et mobile) |

`pnpm test:e2e` lance son propre serveur sur les ports 4100 et 5174 avec `.workspaces/e2e` : il
ne touche pas à un `pnpm dev` ouvert. `E2E_COMPILE=1 pnpm test:e2e` les passe sur la page
compilée, servie par le serveur comme avec `pnpm demarrer`. Pour Chromium : `pnpm exec playwright install chromium`
la première fois.

Un test navigateur qui crée un agent par l'API donne toujours sa commande, ou `NO_AI`
(`e2e/helpers.ts`) pour un simple shell : sans commande, l'agent lance la première IA de « Mes IA »,
la vraie si elle est installée, avec de vrais jetons dépensés.

## Sécurité

Chaque terminal est un vrai shell avec les droits de l'utilisateur qui lance le serveur, et les
IA y exécutent des commandes. Le serveur n'écoute que sur `127.0.0.1`, sauf avec
`pnpm demarrer --reseau` : il s'ouvre alors au Wi-Fi, pour les seuls appareils appairés
(ADR-0034). Voir [`../SECURITY.fr.md`](../SECURITY.fr.md).

## Téléphone sur le Wi-Fi de la maison

1. Lancer `pnpm demarrer --reseau` (avec `--projet …` comme d'habitude). Sous Windows, au
   premier lancement, le pare-feu demande d'autoriser Node.js : cocher « Réseaux privés »
   seulement.
2. Sur le PC : Réglages > Téléphone > « Ajouter un téléphone ».
3. Le téléphone, sur le même Wi-Fi, scanne le QR code avec son appareil photo, nomme
   l'appareil, touche « Appairer ». Pour l'avoir en icône : menu du navigateur, « Ajouter à
   l'écran d'accueil ».
4. Pour couper l'accès d'un appareil : Réglages > Téléphone > « Retirer » sur le PC.

Le QR code ne marche que 5 minutes et pour un seul appareil. La commande vocale ne marche pas
encore sur le téléphone (le navigateur exige une connexion chiffrée pour le micro).
