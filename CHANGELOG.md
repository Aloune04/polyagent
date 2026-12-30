# Changelog

Les changements notables de Polyagent, du plus récent au plus ancien. Format inspiré de
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Pas encore de version publiée : les
entrées suivent les phases du plan (`docs/plan-multi-ide-ia.md`).

## Non publié

### Ajouté (décembre 2026)

- pnpm passe à 10.34.10 (failles corrigées dans pnpm).
- L'image Docker de l'application est plus légère et contient moins de programmes : base réduite, sans
  compilateur ni client SSH, correctifs de sécurité pris à la construction.
- Corrigé : quand une IA n'avait plus de crédit, celle qui la remplaçait ne savait rien de votre
  conversation. Elle en reçoit maintenant les derniers échanges (Claude Code et Codex).
- Corrigé : après avoir ouvert ou rechargé la page, la molette ne remontait plus dans la conversation d'une IA
  en plein écran (Codex, par exemple).
- Les agents Codex gardent leur conversation dans le terminal, avec une barre de défilement.
- Volume de la musique : un clic sur la note ouvre un curseur, avec « Couper la musique ». Le choix est
  gardé, et le curseur est aussi dans la fenêtre de « Rejouer la musique du projet ».
- « Bureau » : vos agents dans un open space, à la place des terminaux. Ils travaillent à leur bureau, lèvent
  la main, dorment sur le canapé, prennent un café ou discutent au repos. Un clic ouvre le terminal, celui du
  directeur en costume-cravate compris (ADR-0099). La question d'un agent qui attend est écrite au-dessus de
  sa tête, le tableau blanc compte les agents par état, et la nuit tombe à 20 h.
  Au repos, on y fait aussi des tractions, comptées par le responsable des compétences.
- Corrigé : au premier aperçu, Windows demandait d'autoriser Node.js dans le pare-feu. L'aperçu n'ouvre
  plus rien hors de votre PC.
- Corrigé : après une première installation, « Ouvrir un projet » ne proposait pas le projet de démo, alors
  que le README et l'installateur y envoyaient.
- Copier depuis le terminal d'un agent : sélectionner à la souris suffit, et une commande coupée par l'IA
  est recollée. Avant, l'IA capturait la souris et rien n'était sélectionné (ADR-0098).
- L'autonomie du directeur peut avoir une limite, en jetons ou en heures : valeurs proposées ou libre.
  Sa fenêtre s'explique en quatre phrases courtes (ADR-0097).
- Corrigé : la musique d'ambiance couvrait la voix quand « Dis Polyagent » était coché. C'est
  maintenant un fond : plus basse partout, encore plus pendant l'écoute, presque muette dès que quelqu'un
  parle.
- Corrigé : dans Réglages > Coûts, le budget du jour effacé revenait tout seul avant l'enregistrement.
- « Autonomie » se lance aussi depuis l'onglet Direction, projet par projet, avec deux choix clairs :
  « Kanban » ou « Projet complet » (ADR-0096).
- « Bloc de discours » en bas de chaque terminal d'agent : une seule zone où écrire, où le curseur se
  place dès qu'on clique le terminal ou que la souris y reste. Corrigé : un terminal ouvert dans deux
  pages apparaissait coupé en deux, avec deux zones d'écriture (ADR-0095).
- Sur l'écran d'accueil, « Projets récents » se déplie, comme « Autres façons de démarrer ». Le démarrage
  guidé ne s'ouvre plus tout seul : son bouton est mis en avant la première fois.
- L'usine de l'écran d'accueil joue de la musique, avec son bouton : un instrument par fenêtre, une
  montée de harpe par projet, des notes dans le sable. Son coupé à l'ouverture (ADR-0094).
- L'écran d'accueil s'anime : le logo devient une usine de grains d'où sortent des projets, avec du
  sable à creuser à la souris. Le thème sombre devient le thème par défaut (ADR-0093).
- L'écran d'accueil montre le logo de Polyagent. « Configuration guidée » y devient un vrai bouton,
  « Démarrage guidé », car il enchaîne sur la création du projet (ADR-0074).
- Chaque icône a une info-bulle lisible au survol ou au clavier, en français ou en anglais selon la
  langue choisie, y compris les icônes qui n'en avaient pas (ADR-0090).
- Une IA qui s'arrête toute seule est signalée en moins d'une minute : « IA arrêtée » sur l'agent, la
  frise et l'onglet du projet, une notification, et un bouton « Relancer l'IA » qui reprend sa
  conversation. Un directeur arrêté ne compte plus comme prêt : ce qui lui est destiné attend
  (ADR-0087).
- « Autonomie », second niveau au choix : la personne donne un but et des critères de fin, le directeur
  crée ses propres cartes (dix ouvertes au plus, marquées sur le tableau, retirées d'un clic) et
  demande au chef de projet de les suivre. Il n'en valide aucune, et les sujets réservés sont
  proposés en brouillon (ADR-0089).
- Rejouer la musique du projet (note avec une flèche, en haut à droite) : tout son historique, agents
  supprimés compris, en une à trois minutes, avec pause, arrêt et qui joue (ADR-0088).
- « Autonomie » : le directeur mène seul les cartes déjà sur le tableau, jusqu'à « À valider », et note
  chaque décision avec sa raison. Fusions, pushs, suppressions, dépenses, clés, données personnelles
  et règles métier restent à la personne : le serveur les refuse au directeur (ADR-0085).
- Interface en anglais, au choix : à la première ouverture, sur l'écran d'accueil ou dans Réglages >
  Apparence (ADR-0084). Messages du serveur, rôles et voix suivent, et les
  nouveaux agents écrivent alors en anglais (ADR-0086). L'aide est à jour : idée, tableau, Jira, règles métier, langue.
- Musique d'ambiance (note de musique en haut à droite) : chaque agent au travail joue d'un
  instrument, avec les lignes de code qu'il écrit (ADR-0083).
- Le curseur se place seul dans le terminal où la souris reste, ou mis en plein écran : plus besoin
  de cliquer pour écrire. Corrigé : le zoom et le rechargement de la page mélangeaient ou perdaient
  le texte des terminaux (ADR-0082).
- Un agent reçoit sa consigne même après un texte tapé puis effacé dans son terminal : Polyagent
  croyait que la personne écrivait encore. Les messages gardés sont aussi retentés chaque minute.
- L’onglet Métier montre les règles métier validées, par équipe, avec leur source. Le directeur
  présente à la personne celles qui attendent son accord et enregistre sa réponse (ADR-0080, ADR-0081).
  Corrigé : le compte rendu d’une équipe fermait la question posée à la personne.
- Pendant l’étude d’une idée, la page Idées montre ce que fait chaque agent et permet de répondre à
  ses questions sans ouvrir son terminal (ADR-0078). Corrigé : un message gardé pouvait valider
  « No, exit » à l’ouverture de la page et arrêter l’agent.
- « Nouveau projet » demande si l’idée est prête et propose de la faire étudier d’abord (ADR-0076).
  L’étude part après le choix du suivi, gardé pour le lancement (ADR-0077). Elle conseille les
  équipes, que la personne choisit ensuite (ADR-0079).
- Tout nouveau projet reçoit une documentation de départ (spec, ADR, feuille de route, runbook,
  tutoriel, changelog). Avec un tableau, le chef de projet propose dès son premier tour plusieurs
  cartes et un premier sprint (ADR-0075).
- Configuration guidée au premier accueil et création de projet à partir d’une idée (ADR-0074).
  Choisissez vos IA, GitHub, le suivi avec ou sans Jira et les équipes du projet. Le lancement
  du chef de projet et du directeur est coché par défaut et peut être décoché. Le directeur reçoit le projet à suivre.
- Le logo Polyagent et le raccourci ramènent à l'accueil sans couper la session en cours.
- Menu « Trust this repository? » de Claude Code 2.1.357 reconnu : Polyagent tapait la consigne de
  l'agent dedans, ce qui choisissait « No, exit », et Claude quittait.
- Téléphone : les terminaux défilent au doigt ; le volet voix se réduit en bulle ou s'agrandit ; le
  son est débloqué au premier toucher. En plein écran, la croix remet le terminal dans la grille au
  lieu de supprimer l'agent.
- Pause propre avant la fin du quota (ADR-0073) : au-delà d'un seuil (90 % par défaut, Réglages >
  Projet) et sans autre IA disponible, les agents finissent leur tour, écrivent leur passation et
  se mettent en veille ; ils reprennent seuls au retour du quota, messages gardés compris.
- Le tableau est une option (ADR-0072) : le chef de projet demande s'il faut piloter avec cartes et
  sprints. Un agent relancé suit les consignes actuelles de son rôle et de Polyagent.
- Les agents ne demandent plus de phrase de passe SSH (ADR-0067) : leurs terminaux n'exécutent pas
  le `~/.bashrc` de la personne et reçoivent de faux `ssh-add`/`ssh-agent` ; le raccourci du
  bureau charge nvm si Node n'est pas dans le PATH.
- Script d'installation (ADR-0066) : après le clone, `installer.cmd` (Windows, double-clic) ou
  `./installer.sh` (Linux, macOS) installe Node 22, pnpm, les dépendances, le compilateur sous
  Linux et Claude Code s'ils manquent, puis un raccourci « Polyagent ».
- Écran d'accueil au lancement (ADR-0060) : rien ne tourne avant le choix d'un projet ;
  « Agents à relancer » : les chefs (par défaut), tous, ou aucun. Deux boutons, « Nouveau
  projet » et « Ouvrir un projet » ; `--projet` et `POLYAGENT_ACCUEIL=non` ouvrent directement.
- « Nouveau projet » reprend les réglages d'un projet récent (ADR-0061) : équipes, Jira,
  intégration ; jamais le dépôt, le tableau ni les agents.
- « Nouveau projet » part d'une idée, de la Direction ou d'un dépôt (ADR-0062).
- Onglet Direction rouvert : seul le directeur repart, ses collègues restent en veille jusqu'à ce
  qu'on leur écrive (ADR-0063).
- « Partir d'une idée » ouvre un tableau des idées neuf ; les anciennes sont rangées, jamais
  supprimées, et peuvent ressortir (ADR-0064). La liste des idées s'élargit en glissant son bord.
- Une idée lancée ou en POC : le directeur prépare d'abord le projet avec la personne (Jira,
  équipes), puis lance le chef de projet (ADR-0065). On reste dans l'onglet Direction après la
  décision.
- Onglet Direction : le directeur seul en haut à gauche ; ses collègues n'y ont un terminal que
  s'ils travaillent, attendent ou sont en erreur.
- Deux campagnes de tests au plus à la fois, tous agents confondus
  (`POLYAGENT_TESTS_PARALLELES`) : onze agents lançant vitest ensemble avaient planté le PC.
- `CLAUDE.md` pour les sessions Claude Code dans ce dépôt.

### Corrigé (décembre 2026, bugs vus en tournant la vidéo de démo)

- La consigne d'un agent Claude Code partait parfois 2 minutes trop tard : au lancement quand l'écran
  d'accueil est animé, et après chaque contexte vidé, ce qui refusait aussi la tâche suivante
  (« se vide déjà »). Claude Code signale maintenant que sa session est prête (ADR-0091).
- Une carte confiée à un agent déjà existant restait dans « À faire », même codée et fusionnée :
  `nouvelle_tache` donne maintenant la carte, et le tableau suit l'agent dessus (ADR-0092).
- Un agent mis en veille laissait une tuile vide « Erreur » dans la grille, en plus de la sienne.
- L'aperçu de la dernière version construite et la relecture d'une étape restaient blancs quand un
  autre onglet était au premier plan : leur adresse nomme maintenant le projet.
- En anglais, le directeur et le chef de projet créés par Polyagent s'appellent « Director » et
  « Project lead », et les agents reçoivent aussi dans leur consigne la demande d'écrire en anglais.
- Menu « faire confiance à ce dossier ? » de Claude Code : « 1 » ou « oui » choisissait « No,
  exit » et l'agent quittait. Le menu sans numéros est lu comme un menu, la réponse devient
  flèches puis Entrée ; sa ligne d'aide n'est pas un choix.
- Un port que les navigateurs refusent (6000, ERR_UNSAFE_PORT…) n'est plus donné à un projet ;
  le premier port proposé est 6001.
- Les tests de la copie de build trouvent les dépendances que l'agent installe lui-même
  (jsdom, vitest) : le lien `node_modules` suit son worktree.
- `PORT` ou `SERVER_PORT` suffit : serveur, page et outils des agents visent le même port.
- Un `package-lock.json` non suivi ne bloque plus la fusion : Polyagent n'en écrit plus
  (`--no-package-lock`) et met de côté, dans `state/mis-de-cote`, un fichier généré qui gêne ;
  `.playwright-mcp/` est ignoré.
- Réveil d'un agent en 5 s au lieu de 2 min, sans être rendormi aussitôt : l'IA relancée est
  lue par son terminal jusqu'à son premier hook ; la porte des réveils ne couvre que le
  lancement.
- Le mode de permission choisi par Maj+Tab (accepter les modifications, auto, manuel) est
  repris après une veille ou un redémarrage.
- Un message à un agent qui démarre est gardé puis remis dès qu'il a reçu son rôle : l'étude
  d'une idée ne cale plus.
- Les terminaux trouvent `claude` installé dans `~/.local/bin` même hors du PATH.
- Tests navigateur cassés pendant la période sans CI réparés.

### Corrigé

- La fenêtre « Git for Windows » (`git-askpass`) ne s'ouvre plus quand le push d'un agent est
  refusé : `GIT_ASKPASS=false`, git échoue dans le terminal de l'agent.

### Ajouté

- Les agents de l'onglet Direction (directeur et ses collègues) gardent une conversation par
  projet : à leur lancement, ils reprennent celle du projet choisi en dernier, jamais celle d'un
  autre ; les autres attendent dans `state/conversations/<agent>/<projet>/`.
- Les cartes d'un découpage deviennent des tickets Jira sur demande (ADR-0057) : case « Créer aussi
  un ticket Jira par carte » quand le projet suit Jira ; chaque carte liée à son ticket, sans
  doublon à l'import.
- Décision sur une idée (ADR-0059, partie 3) : « Lancer le projet » ou « Faire un POC » crée le
  dépôt avec `docs/idee.md`, l'ouvre et lui donne son chef de projet ; « Plus tard », « Refuser ».
- La légende des couleurs des agents quitte le bandeau : elle est dans la bulle d'un agent au
  survol, sa couleur à lui en gras.
- Étude d'une idée (ADR-0059, partie 2) : « Demander une étude » sur la fiche d'une idée ;
  chef de projet (études), directeur financier, responsable des compétences, innovation (au
  choix) et critique écrivent chacun leur partie (`lire_idee`, `ecrire_etude`) ; le directeur
  la résume une fois complète.
- Tableau blanc des idées (ADR-0059, partie 1) : bouton « Idées » de l'onglet Direction,
  post-its déplaçables au doigt ou à la souris, regroupés en idées ; le directeur le lit
  (`idees`) et y pose des post-its (`ajouter_note`).
- Le directeur suit les sprints (ADR-0058, partie 2) : leur ligne dans `projets`, outils `sprint`
  (cartes par colonne, bloquées et pourquoi) et `clore_sprint` ; fin de sprint signalée une fois,
  revue avec le chef de projet et sprint suivant proposé.
- Kanban à sept colonnes (ADR-0058, partie 3) : Backlog, À faire, En cours, Tests, Relecture, À
  valider, Terminé. La carte suit le rôle de ses agents au travail ; un build rouge la renvoie
  En cours, retour compté (« ↩ 2 »). Les cartes « En revue » deviennent « À valider ».
- Le tableau pilote le travail (ADR-0058, partie 1) : le chef de projet commence par le tableau
  (découpage, sprint) puis prend les cartes une à une (`demarrer_carte`) ; chaque agent est sur
  une carte (`creer_agent` prend `carte`, sinon celle de son plan ou de son chef) ; un membre
  d'équipe sans carte est refusé sur un projet qui a des cartes.
- Téléphone : une barre de touches sous chaque terminal (Tab pour accepter la proposition de
  l'IA, Maj+Tab, Échap, flèches, Entrée, Ctrl+C), sur écran tactile seulement ; le terminal garde
  le focus, le clavier reste ouvert.
- Découper les ADR en cartes et proposer un sprint (ADR-0057, partie 4) : outils `lire_adr` et
  `proposer_decoupage` (directeur, chef de projet) ; brouillon au-dessus du tableau, chaque carte
  gardée, renommée, dans le sprint ou non, durée mesurée du sprint ; « Créer les cartes ».
- Le directeur écrit dans Jira (ADR-0057, partie 2) : `jira_creer_projet`, `jira_ticket` (créer
  ou modifier, critères compris), `jira_sprint` (sprint et ses tickets). Chaque écriture attend
  la personne dans « Jira à valider » (Écrire ou Refuser), sauf écriture automatique du projet ;
  créer un projet attend toujours. Jamais de suppression.
- Préparer un projet avec le directeur (ADR-0057, partie 1 et lecture Jira) : un projet neuf,
  sans équipes ni Jira, affiche « Projet à préparer » ; « Préparer avec le directeur » le lui
  demande. Ses outils `preparer_projet` (équipes, projet Jira suivi, équipes d'un autre projet
  proposées) et `jira_projets` (projets du site, le plus proche marqué). Rien n'est écrit dans
  Jira.
- Questions avec réponse proposée (ADR-0046) : `poser_question` reçoit `defaut` et `raison` ;
  bouton « À valider » qui réunit les questions de tous les projets, accepte une proposition ou
  plusieurs après un récapitulatif ; « accepte les propositions » à la voix. Jamais pour une
  fusion, un push, une dépense, des données personnelles ou une suppression.
- Où part le temps, 2e partie (ADR-0045) : Réglages > Temps (attentes en cours, chiffres par
  jour, dernières tâches) et outil `temps` du directeur.
- Où part le temps, 1re partie (ADR-0045) : chaque changement d'état des agents est noté sans
  contenu ; par tâche et par jour, attente de la personne, temps en rouge, délai avant fusion,
  tâches fusionnées (`GET /api/temps`).
- Garde-fous des agents (ADR-0056, temps 1) : aucun jeton du serveur dans leur terminal ;
  Claude Code refuse `git push`, `gh`, la lecture des fichiers de secrets et le mode « bypass
  permissions » ; la consigne des membres le leur dit.
- Intégration continue des branches, 2e partie (ADR-0044) : CI rouge renvoyée à l'agent avec
  les liens (mêmes essais, modèle plus fort) ; « branche prête » attend la CI verte quand le
  réglage est activé.
- Intégration continue des branches, 1re partie (ADR-0044) : réglage par projet, éteint par
  défaut ; activé, la branche d'un agent qui a fini part sur GitHub et ses vérifications sont
  lues toutes les minutes, avec un badge (en cours, verte, rouge, pas de CI).
- Vérifications déclarées par projet, 3e partie (ADR-0042) : le mode auto accepte une commande
  égale mot pour mot à une vérification légère déclarée ; un critère d'une carte peut porter une
  vérification, et se coche seul quand elle passe chez un agent de la carte (décoché si elle
  échoue).
- Vérifications déclarées par projet, 2e partie (ADR-0042) : une vérification légère tourne
  après chaque modification de ses fichiers, sur une copie figée, sans shell, une à la fois pour
  le projet, arrêtée à sa durée maximale. Un badge par vérification ; rouge, ses erreurs partent
  à l'agent comme des tests rouges (mêmes essais, même modèle plus fort).
- Vérifications déclarées par projet, 1re partie (ADR-0042) : Réglages > Projet, nom, commande
  sans shell, dossier, fichiers concernés, durée, poids ; proposées d'après le `pom.xml` ou les
  scripts du `package.json`. Gardées par Polyagent, jamais dans le dépôt.
- Jetons et clés dans le trousseau du système (ADR-0055) : jeton GitHub, clé OpenAI, jeton
  OpenLegi, jeton Jira et clés des fournisseurs quittent `reglages.json` pour le Gestionnaire
  d'identification de Windows (Trousseau sous macOS). Déplacés seuls au premier démarrage ;
  sans trousseau (Docker), ils restent dans le fichier.
- Thèmes (ADR-0054) : Réglages > Apparence, Système (suit le mode clair ou sombre de
  l'appareil, par défaut), Sombre, Clair, Coloré, Contraste élevé. Choix retenu par appareil ; le
  terminal et l'éditeur suivent.
- Le téléphone de partout (ADR-0053) :
  - application installable sur l'écran d'accueil (PWA), page « hors ligne » si le PC est
    éteint ;
  - accès en HTTPS de partout par Tailscale, jamais publié sur Internet : Réglages > Téléphone,
    bouton « Publier Polyagent dans Tailscale », guide `docs/telephone-tailscale.md`. Un
    appareil passé par Tailscale doit quand même être appairé ;
  - notifications « Polyagent : <agent> vous attend » (cloche de la barre du haut), une fois
    par attente, rien d'autre : ni la question, ni le projet, ni du code.
- Équipes métier surveillées (ADR-0052) : une équipe déclarée `"metier": "ecrit"` cite ses
  sources et écrit ses décisions dans `docs/metier/decisions.md` ; vue « Métier » ; la personne
  valide ou refuse chaque décision, un refus part au coach des compétences (gardé, puis remis
  au coach quand il arrive, s'il n'y en a pas encore).
- Jira (ADR-0051), Cloud et Server / Data Center : Réglages > Jira (le jeton reste sur le PC,
  jamais donné aux agents) ; le tableau suit un projet Jira (relu toutes les 2 minutes) ;
  statut et commentaire écrits dans Jira, proposés ou automatiques.
- Tableau agile (ADR-0050) : vue « Tableau » (backlog, à faire, en cours, en revue, terminé),
  relié au plan validé et aux agents ; une carte n'arrive dans « Terminé » qu'après la fusion
  et ses critères d'acceptation cochés ; outils MCP du chef pour le tenir.
- Dossier d'un agent prêt (ADR-0049) : script de préparation par projet ; dépendances
  réinstallées quand le fichier de verrou change, sans erreurs de build renvoyées pendant ce
  temps.
- État des agents sûr pour Claude Code (ADR-0048) : ses hooks disent à Polyagent quand il
  travaille, attend une réponse ou a fini, au lieu de le deviner à l'écran.
- Un build rouge qui ne vient pas de l'agent ne lui est plus renvoyé (ADR-0043) : quand ses
  erreurs sont dans des fichiers qu'il n'a pas modifiés et que la branche de base échoue de la
  même façon, le chef de projet est prévenu une fois, et l'agent garde ses essais et son
  modèle. Il porte « À valider par la personne ».
- Une commande en cours garde son agent éveillé (ADR-0041) : la veille ne ferme plus le
  terminal d'un agent dont l'IA attend la fin d'un build ou de tests. Au bout de 30 minutes
  (`COMMAND_NOTICE_MS`), son chef est prévenu, rien n'est arrêté. Une mise en veille demandée
  quand même le dit : dans l'historique, au chef, puis à l'agent à son réveil.
- Voix, en trois réglages du panneau Voix, éteints par défaut (ADR-0037, ADR-0038, ADR-0039) :
  - « Annonces vocales » : Polyagent dit à voix haute, en phrases fixes, un compte rendu, une
    question d'agent ou un projet à l'arrêt. Les questions passent en premier ; une phrase à la
    fois, la même phrase pas deux fois en 10 s, rien pendant que la personne parle.
  - « Écouter ma réponse » : après une question dite à voix haute, le micro s'ouvre seul. Ce
    qui est dit part à l'agent qui a posé la question, même dans un autre projet.
  - Réglages > Voix : qui lit, entre le navigateur (gratuit, repli), Piper (voix locale de la
    pile Docker, si `POLYAGENT_VOIX_URL` est donné) et OpenAI (avec votre clé, voix au choix,
    la page n'en garde que les 4 derniers caractères). « Essayer la voix » lit une phrase et
    dit ce qui ne va pas. Avec OpenAI, les phrases dites quittent le PC.
  - Outil `parler` du directeur : une ou deux phrases à voix haute (300 caractères au plus),
    avec `attendre_reponse` une question dont la réponse parlée arrive dans son terminal.
- Mode Auto limité (ADR-0038) : bouton « Auto » par projet, éteint par défaut et après chaque
  redémarrage, avec une confirmation. Il répond « oui, cette fois » aux demandes
  d'autorisation d'une commande Bash qui lit ou vérifie le projet (`git status`, `git diff`,
  `ls`, `pnpm test`, `pnpm lint`…). Jamais une installation, une suppression, un push, un
  fichier à modifier ni internet. Chaque validation est écrite dans l'historique de l'agent et
  dans le journal du projet (info-bulle du bouton).
- Indicateur d'attention : chaque agent et chaque étape du schéma disent « À valider par la
  personne » (réponse, autorisation, branche prête à fusionner, build abandonné) ou « Avance
  seule ». Le directeur le lit dans `point_projet` et `agents`. Rien ne se valide tout seul.
- Schéma du plan : un anneau vert tourne sur l'étape dont un agent travaille, et une étape
  s'agrandit quand la souris reste 3 secondes dessus (réglage « Zoom au survol »).
- Bouton Pause / Reprendre dans la barre du haut : en pause, plus d'alerte « à l'arrêt » ni
  d'envoi au directeur. La pause tombe quand un agent se remet au travail.
- Un agent fini (branche fusionnée, rien en attente) n'est plus rebâti à la reprise ni ne reçoit
  d'erreurs de build. Bouton « Fermer les finis (N) » : supprime ces agents après
  confirmation. Outil `fermer_agent` : le directeur, le chef de projet ou le chef d'équipe
  ferment ainsi un agent fini, jamais un agent au travail ni non fusionné.
- Durée estimée de chaque tâche, donnée au directeur et au chef qui crée l'agent : médiane des
  tâches du même rôle et de la même difficulté, pas d'estimation sous 2 tâches comparables.
  Visible dans `point_projet`, `agents` et `creer_agent`, pas dans l'interface.
- Difficulté et modèle par tâche : `creer_agent` prend une difficulté de 1 à 4 et le modèle
  vient de la table des Réglages. Badge de niveau coloré sur chaque agent, tarif par modèle et
  coût par niveau dans Réglages > Coûts (étude : `docs/etude-difficulte-et-modele.md`).
- D'autres fournisseurs que Anthropic derrière Claude Code (ADR-0036) : DeepSeek, Kimi, GLM ou
  Ollama sur le PC. Réglages > Fournisseurs garde leur clé et les rôles qu'ils servent ; à la
  création d'un agent, le champ Fournisseur choisit pour lui. L'agent garde ses outils, ses
  autorisations et le suivi des coûts ; la clé Anthropic du PC n'est jamais envoyée ailleurs.
- Polyagent en image Docker (ADR-0035) : `docker compose up --build polyagent` lance
  l'application avec Claude Code, sur `127.0.0.1:4000`. Les projets du client sont un dossier
  monté, l'IA utilise sa clé (`ANTHROPIC_API_KEY`) ou son compte. Le premier navigateur
  s'appaire avec un code écrit dans les logs.
- Une question d'agent restée sans réponse 10 minutes est retapée une fois chez celui qui doit
  répondre. Les comptes rendus au directeur sont gardés sur disque jusqu'à leur remise.
- Polyagent sur le téléphone, sur le Wi-Fi de la maison (ADR-0034). `pnpm demarrer --reseau`
  ouvre le serveur au réseau ; sur le PC, Réglages > Téléphone affiche un QR code que le
  téléphone scanne pour s'appairer (code valable 5 minutes, pour un seul appareil). Seuls les
  appareils appairés ont accès, chacun retirable depuis le PC ; un appareil non appairé ne voit
  qu'une page d'explication. La page s'installe sur l'écran d'accueil (manifeste, icône).
- Vérifications automatiques sur GitHub (`.github/workflows/verifications.yml`) : à chaque PR
  et sur main, format, lint, types et tests serveur, puis les tests navigateur sur le projet de
  démo. En cas d'échec, le rapport et les traces Playwright sont gardés 7 jours.

- Escalade de modèle dans l'auto-correction : quand un build reste rouge après 3 renvois, l'agent
  passe au modèle du dessus et reçoit de nouveau ses essais, même si l'erreur est identique, mais
  seulement après un nouveau build de sa part. L'échelle est la table des modèles par difficulté
  des Réglages (`haiku → sonnet → opus` par défaut). Il ne s'arrête qu'au dernier modèle ou avec
  un modèle hors de cette échelle. La timeline note « Build ou tests rouges : escalade », et le
  panneau de l'agent affiche le changement de modèle.
- Les tests du projet de l'agent comptent comme un build rouge : après un build réussi, Polyagent
  lance `npm test` si le projet a un script `test` (2 minutes au plus). Des tests en échec ne
  bloquent pas l'aperçu, mais leurs erreurs sont renvoyées à l'agent (« Les tests échouent… ») avec
  les mêmes essais et la même escalade de modèle ; le panneau de l'agent les liste.

### Modifié

- Le replay garde les 30 derniers builds réussis de chaque agent (réglable avec `REPLAY_KEEP`) :
  les plus anciens sont effacés, au lancement et à chaque nouveau build. Leurs étapes gardent
  leurs fichiers et leurs erreurs, mais plus leur aperçu.

### Corrigé

- L'app de l'écran d'accueil d'un iPhone reste appairée (ADR-0053) : un code à 6 chiffres, affiché
  sous le QR code, se tape sur la page « pas appairé » de l'app ; le même téléphone appairé de
  nouveau remplace l'ancien au lieu d'en ajouter un.
- Plus de fenêtre de connexion GitHub ouverte par un agent (ADR-0056) : git ne demande jamais
  d'identifiant dans le terminal ni les scripts d'un agent, il échoue avec son message.
- Changer le modèle d'un agent ne modifie plus le modèle par défaut de ton Claude Code. Polyagent
  tapait `/model` dans la session, et Claude Code enregistrait ce modèle dans
  `~/.claude/settings.json` pour toutes les sessions futures (vu avec l'escalade de modèle). Un
  agent au repos est maintenant relancé sur sa conversation avec `--continue --model`, pour cette
  session seulement ; un agent au travail, ou un changement en lot (Réglages > Coûts), prend le
  modèle à son prochain lancement.
- Le replay ne marque plus comme « changés » les fichiers exécutables du dépôt (scripts). Chaque
  étape est une copie dont les fichiers n'ont pas le bit exécutable : comparée à la branche de
  base par `git diff`, elle différait de tous les fichiers en `100755`. La comparaison se fait
  maintenant sur le contenu.
- Sur le téléphone, la fenêtre Réglages ne déborde plus de l'écran : les onglets défilent sur
  le côté et un long chemin ne l'élargit plus.
- Le test navigateur « two agents merge » n'échoue plus une fois sur quatre. Après une fusion,
  la page bougeait sous la souris immobile : le terminal voisin s'agrandissait (zoom au survol)
  et couvrait le bouton « Fusionner » suivant, jusqu'à la fin du délai. Le test coupe le zoom au
  survol, et crée un dépôt distant à une nouvelle adresse à chaque passage pour pouvoir être
  rejoué plusieurs fois de suite.
- Le test navigateur « two agents work side by side » attend que chaque agent ait écrit tous ses
  fichiers : un premier build pouvait réussir avant (une fois sur deux sous charge).

- Windows : le serveur ne s'essouffle plus au lancement. Pour savoir si une IA tourne dans un
  terminal, il lançait PowerShell et une requête WMI à chaque question, jusqu'à quatre fois par
  seconde et par agent pendant la relance de tous les agents par `pnpm demarrer` : des dizaines de
  PowerShell à la fois saturaient la machine. Une seule liste des programmes, partagée par tous
  les terminaux et relue au plus toutes les 2 secondes, répond maintenant à toutes ces questions.
- Windows : fermer ou mettre en veille un terminal n'écrit plus « Error: AttachConsole failed »
  dans le journal du serveur. node-pty lançait, à chaque fermeture, un petit programme qui
  cherchait les programmes du terminal alors que Polyagent venait déjà de les arrêter ; ce
  programme plantait (sans faire tomber le serveur) puis node-pty tuait 5 s plus tard le numéro
  de l'ancien shell, que Windows a pu donner entre-temps à un autre programme. Polyagent saute
  maintenant cette recherche, devenue inutile.

### Sécurité

- Avec `HOST=0.0.0.0`, le serveur n'accepte plus n'importe quel nom : seulement `localhost` et
  les adresses du PC ; depuis le réseau, seulement les appareils appairés (ADR-0034).
- Une page web ouverte dans le même navigateur ne peut plus piloter Polyagent (ADR-0032).
  Avant, un autre site pouvait envoyer au serveur local une requête qui ouvre un terminal ou
  crée un agent. Le serveur refuse maintenant toute requête qui agit, et toute connexion
  WebSocket, venue d'une autre page que celle de Polyagent (`Origin`), ainsi que toute
  adresse qui ne désigne pas la machine (rebinding DNS). Les aperçus (`/live/`) et les outils
  sans navigateur (chefs, scripts) ne changent pas. Le proxy du mode `--dev` garde l'adresse
  de la page.

### Ajouté

- Veille rapide (ADR-0033) : un agent au repos depuis 2 minutes ferme son terminal, dans tous
  les onglets (avant : onglets en arrière-plan, 10 minutes). Le directeur a un outil
  `reveiller_agent` pour rouvrir le terminal et l'IA d'un agent quand il faut lui confier du
  travail. Au plus 2 réveils à la fois. Tous les agents reçoivent la consigne de répondre court et droit au but. Compteur de jetons dépensés à droite de la barre des onglets.
- Veille des terminaux (ADR-0031) : la limite de terminaux n'empêche plus d'ouvrir un agent.
  L'agent au repos depuis le plus longtemps (jamais un chef de projet ni le directeur) se met en
  veille et laisse son terminal ; sa branche et sa conversation restent, et il se réveille dès
  qu'on lui écrit ou par « Réveiller ». Les agents d'un onglet en arrière-plan au repos depuis
  10 minutes s'endorment aussi (`SLEEP_MS`). Sans place à libérer, le nouvel agent attend un
  terminal et démarre seul dès qu'il y en a un.
- Chefs de projet bloqués visibles (ADR-0030) : l'onglet d'un projet écrit « chef : attend »,
  « chef : IA arrêtée » ou « à l'arrêt » (plus personne n'y travaille depuis 2 minutes), et
  l'onglet Direction montre une ligne par projet avec ce que fait son chef de projet (sa
  question ou son dernier message), les bloqués en premier ; un clic mène au chef. Quand un
  projet s'arrête sans que son chef ait rendu compte, Polyagent prévient le directeur.
- Directeur prêt dès le lancement (ADR-0029) : `pnpm demarrer` ouvre l'onglet Direction
  derrière le projet et crée le directeur s'il n'y en a pas (`--sans-directeur` pour s'en
  passer) ; un directeur déjà là reprend sa conversation.
- Guide dans la page Aide (ADR-0028) : « Demander au guide » ouvre une IA en lecture seule
  qui lit la documentation de Polyagent et l'état de vos onglets (agents, ce qu'ils attendent,
  terminaux et limite), puis répond dans la page Aide. Elle ne modifie rien et dit où agir.
- Limite de terminaux réglable dans Réglages > Projet : elle vaut pour tous les onglets
  ensemble, s'applique tout de suite et reste pour les lancements suivants. Elle passe de 8 à
  12 par défaut, et le message « Limite … atteinte » dit où la relever.
- Tous les onglets reviennent au lancement (ADR-0027) : `pnpm demarrer` rouvre les projets
  ouverts à l'arrêt et l'onglet Direction, avec leurs agents, à côté du projet choisi en
  dernier (ou de `--projet`), et dit lesquels sont revenus. Seul l'onglet devant fait tourner
  les aperçus de ses agents : ceux des autres onglets se mettent en pause et reprennent quand
  vous les choisissez, ou dès qu'on les demande.
- Directeur financier des jetons (ADR-0026) : dans l'onglet Direction, le bouton « Coûts »
  crée un agent qui suit les jetons de chaque agent Claude Code (lus dans ses conversations,
  pondérés comme ils sont facturés), alerte à 80 % puis 100 % du budget du jour, change les
  modèles en lot (par projet, équipe ou rôle) et fait vider les contextes trop longs, avec
  votre accord. Réglages > Coûts montre les jetons du jour, le total et le contexte de chaque
  agent, le budget, et fait les mêmes actions.
- Contexte vidé entre deux tâches : l'agent écrit sa passation, sa session est vidée, puis il
  relit sa fiche, sa passation et sa tâche. Les chefs donnent ainsi la tâche suivante
  (`nouvelle_tache`) et vident leur propre session après chaque étape du plan.
- Le directeur financier et le responsable des compétences rendent compte au directeur
  (`rendre_compte`), et leurs demandes d'autorisation lui remontent.
- Responsable des compétences et fiches de rôle versionnées (ADR-0025) : dans l'onglet
  Direction, à côté du directeur, le bouton « Compétences » crée un agent qui lit le travail
  des coachs de compétences de chaque projet, les interroge et propose de nouvelles versions
  des fiches de rôle de Polyagent. Chaque proposition passe au banc d'essai : la fiche en usage
  et la nouvelle refont les mêmes tâches de référence dans un projet ouvert, puis il les
  compare. Réglages > Compétences montre chaque version, sa raison, son verdict et ce qu'elle
  change ; c'est vous qui l'appliquez (meilleure ou égale, ou sans essai en le confirmant), la
  refusez, ou revenez à la précédente d'un clic. Une version moins bonne ne s'applique pas.
- Onglet Direction (ADR-0024) : le bouton « Direction » ouvre un premier onglet où un
  directeur (Claude Code, Opus) suit tous les projets ouverts. Il reçoit les comptes rendus des
  chefs de projet (outil `rendre_compte`) et les demandes d'autorisation des agents de tous les
  projets, les présente à la personne et transmet ses réponses. Il ne crée, ne modifie, ne
  fusionne et ne pousse rien.
- Le serveur garde plusieurs projets ouverts à la fois, chacun avec ses agents (ADR-0022) :
  chaque requête vise un projet (en-tête `X-Polyagent-Projet`), les outils des chefs donnent
  le leur, et la page reçoit la liste des projets ouverts.
- Onglets de projets : un onglet par projet ouvert, un point rouge quand une IA de ce projet
  attend votre réponse, « + » pour ouvrir un autre projet à côté (dossier, clone ou nouveau
  projet) et × pour en fermer un. Les autres projets continuent en arrière-plan ; chaque
  onglet garde ses agents et ses terminaux.
- Le terminal du chef de projet est toujours le premier de la liste, même créé après les
  autres agents (et « l'agent 1 » à la voix).
- Chaque terminal (agent ou « + Terminal ») a un bouton plein écran à côté de × : il prend
  toute la page sous la barre du haut, et le même bouton le remet dans la grille.
- Mode compilé, désormais le défaut de `pnpm demarrer` (ADR-0023) : la page est construite une
  fois et servie par le serveur, sans Vite. Environ 0,53 Go au lieu de 1,07 Go, et la page
  s'ouvre en 160 à 220 ms au lieu de 450 à 1 350 ms. La construction n'est refaite que si le
  client a changé. `pnpm demarrer --dev` garde Vite et le rechargement à chaud ;
  `E2E_COMPILE=1 pnpm test:e2e` teste la page compilée.

- Les demandes d'autorisation des agents remontent au chef de projet (ADR-0021) : il les
  présente dans son terminal (qui demande, la commande ou le fichier, les choix numérotés),
  attend votre réponse et la transmet à l'agent. Un agent répond aussi au numéro d'un choix
  (« 2 » : oui, et ne plus redemander).

- Outils MCP gratuits par rôle (ADR-0019) : Context7 (documentation à jour) pour l'architecte
  et les développeurs, Playwright et Chrome DevTools (navigateur, Lighthouse) pour le front,
  le testeur, le design et le SEO, axe pour l'accessibilité, Semgrep et Socket (sécurité,
  licences des dépendances) pour le relecteur, la sécurité, le dev back et le juriste
  licences, Exa et arXiv pour la recherche et innovation et le rédacteur marketing. Chaque
  agent reçoit les siens et la façon de s'en servir ; un outil dont le programme manque est
  signalé.
- Skill `verifier-citations-juridiques` pour l'équipe juridique : chaque article, loi ou
  décision cité est vérifié dans Légifrance ou EUR-Lex avant l'avis.
- Onglet « Outils » des réglages : les serveurs MCP, s'ils peuvent tourner sur ce PC, les
  rôles qui s'en servent, et les plugins Claude Code conseillés avec leur commande à copier.

- `pnpm demarrer` : une commande qui lance le serveur et la page, crée le chef de projet
  (Claude Code) s'il n'y en a pas encore, puis ouvre la page dans le navigateur. Options :
  `--projet`, `--objectif`, `--equipes`, `--sans-chef`, `--sans-navigateur`.
- Reprise des agents (ADR-0020) : au redémarrage du serveur ou à la réouverture d'un projet,
  l'IA de chaque agent est relancée seule dans son terminal, avec ses outils. Claude Code
  reprend sa dernière conversation (`--continue`) ; une autre IA, ou un Claude Code sans
  conversation, reçoit à nouveau son rôle et sa tâche.
- Équipe juridique (ADR-0017) : chef d'équipe, DPO responsable des données personnelles et
  sensibles, juriste IA (règlement européen sur l'IA), juriste licences et juriste marketing.
  Ils vérifient chaque référence par les serveurs MCP d'OpenLegi (Légifrance, EUR-Lex),
  rendent leurs avis dans `docs/juridique/` et donnent un feu vert ou rouge.
- Équipe recherche et innovation : chef d'équipe qui priorise, veilleur (veille technologique
  sur le web), critique, innovateur et coach de compétences, rapports dans `docs/innovation/`.
  Le coach lit les fiches de rôle en usage (copiées dans `.polyagent/roles-actuels/`) et
  propose sur sa branche des fiches et des skills renforcés, appliqués à la fusion.
- Onglet « OpenLegi » dans les réglages : jeton vérifié, gardé sur le PC, jamais réaffiché en
  entier. La fenêtre « Nouvel agent » montre les sources d'un juriste et prévient s'il manque.
- Fichiers de rôle : `mcp:` (sources OpenLegi) et `autoriser:` (recherche et lecture web
  seulement).
- Point sur toutes les équipes : chaque agent reçoit des règles communes (lire la
  documentation avant de commencer, rester dans son rôle, vérifier build, tests et diff avant
  « Terminé : », compte rendu en trois points) et chaque chef des règles de conduite d'équipe.
  Fiches renforcées : critères de fin et exigences oubliées (architecte), maquettes,
  accessibilité et erreurs d'API (front), droits, validation et données personnelles (back),
  pyramide de tests et bug d'abord en test (testeur), conformité à la tâche (relecteur), IA et
  OWASP (sécurité), minimisation et variantes (UX), thèmes et animations (UI), lexique et IA
  annoncée (rédacteur UX), preuves des allégations (rédacteur marketing), mesures (SEO),
  pluriels et glossaire (traducteur), relais vers le juridique (chefs dev et marketing).
- Le chef de projet appelle l'innovation pour les idées et le juridique dès le plan et avant
  la fusion.
- Schéma et aperçu en trois tailles chacun : à côté des terminaux, sur toute la page (Échap
  pour revenir) ou en petit carré dans le coin, toujours en direct. Une seule partie occupe la
  page à la fois ; les tailles sont gardées dans le navigateur.
- Barre du haut rangée en groupes (projet, agents, affichage, terminal, outils). Voix, zoom au
  survol, Réglages et Aide deviennent des icônes ; le type de terminal se choisit par une
  petite flèche collée à « + Terminal » au lieu d'une grande liste.
- Plan validé dans le schéma (ADR-0018) : dès votre « oui », le chef de projet publie son plan
  (outil `publier_plan`) et le schéma s'ouvre sur la vue « Plan » : une case par étape, après
  les étapes qu'elle attend, colorée par équipe, avec ses agents et son état (à faire, en
  cours, attend une réponse, erreur, prête à fusionner, terminée) et la progression en haut.
- Vue « Projet » du schéma : tout le projet, les fichiers que chaque agent ajoute ou modifie
  (avec son nom) et les fichiers annoncés par le plan, « à faire » tant que personne ne les a
  écrits. La vue « Agent » garde le schéma d'un agent.
- Boutons « Schéma » et « Aperçu » dans la barre du haut : chacun s'affiche ou se masque d'un
  clic, et le choix est gardé dans le navigateur. Ils remplacent « Les deux / Schéma / Aperçu »
  du panneau.

- Écran « Réglages » (ADR-0016), aussi ouvert en touchant le nom du projet : ouvrir un dépôt
  déjà cloné en parcourant les dossiers du PC, cloner un de ses dépôts GitHub, ou créer un
  nouveau projet (application web React + Vite, ou dossier vide). Plus besoin de relancer le
  serveur avec `MULTI_IDE_PROJECT` : l'IDE change de projet à chaud et rouvre le dernier choisi.
- Jeton GitHub enregistré dans les réglages : vérifié auprès de GitHub, gardé sur le PC dans
  `.workspaces/reglages.json` (jamais commité, jamais réaffiché en entier), envoyé seulement à
  github.com pour cloner, pousser et lister ses dépôts.
- Carte « Création de l'équipe en cours… » : pendant que le chef de projet et les chefs
  d'équipe créent leurs agents, chaque membre apparaît avec son rôle, sa fonction et son étape
  (copie du projet, premier build, démarrage de l'IA, au travail, attend votre réponse).
- Page d'aide agrandie, sur deux colonnes.
- Chef de projet sans objectif : il lit la documentation du projet (README, CLAUDE.md, `docs/`
  ou `doc/` avec les ADR, la feuille de route, le plan), dit où en est le projet et propose la
  prochaine étape avec son plan. Avec un objectif, il lit aussi cette documentation d'abord.
- Une IA qui ne démarre pas (par exemple `claude` absent du `PATH` du serveur) est signalée en
  rouge dans le panneau de l'agent et sur la carte de création, qui reste ouverte.

### Corrigé

- Les réponses automatiques du terminal de la page au programme (position du curseur, focus)
  ne comptent plus comme une frappe : elles retardaient jusqu'à 30 secondes les lignes de
  Polyagent (comptes rendus, demandes, consignes) envoyées à une IA comme Claude Code.
- Un compte rendu au directeur pouvait être tapé deux fois et le suivant perdu quand deux
  envois se croisaient. Les lignes de Polyagent ne se mêlent plus entre elles ni à ce que vous
  tapez dans un terminal : elles attendent que vous ayez fini.
- Au lancement, l'IA d'un agent (directeur compris) restait parfois absente de son terminal :
  la commande attend maintenant l'invite du shell (jusqu'à 60 secondes, PowerShell est lent
  quand tous les terminaux démarrent ensemble), est retapée si le shell l'a jetée, et
  `claude --continue` qui ne retrouve pas sa conversation laisse place à une conversation
  neuve, briefée à nouveau. Si l'IA ne démarre toujours pas, l'agent le dit.
- Après une suppression d'agent en erreur, la page gardait l'agent affiché : le bouton « Chef
  de projet » menait alors à ce chef fantôme au lieu d'en créer un. L'agent disparaît de la
  page dans tous les cas, et l'infobulle du bouton dit s'il va au chef existant.
- Windows : Claude Code ne démarrait parfois pas dans le terminal d'un chef de projet. La
  commande était tapée dès l'ouverture du terminal, avant que PowerShell soit prêt, et se
  perdait. L'IDE attend maintenant l'invite du terminal (15 s au plus) avant de lancer l'IA,
  à la création comme à la reprise après un redémarrage.
- Windows : supprimer un agent échouait avec « EBUSY: resource busy or locked, rmdir … ». Les
  programmes lancés dans son terminal (Claude Code, ses serveurs MCP) survivaient à la
  fermeture du terminal et gardaient son dossier. L'IDE les arrête tous avant d'effacer le
  dossier, réessaie quelques secondes, et si un autre programme le garde encore (éditeur,
  Explorateur), l'agent disparaît quand même et son dossier est effacé au prochain démarrage.
- Plus de « ws proxy error: write ECONNABORTED » dans la console de `pnpm dev` quand un
  onglet est rechargé ou fermé : une connexion en direct coupée est normale.
- Un clic à côté de la fenêtre « Nouvel agent » la fermait et effaçait la saisie : elle reste
  ouverte, et ce qui a été tapé revient si on la ferme par Échap ou ×.
- La fenêtre « Nouvel agent » se ferme dès que l'agent existe, sans attendre son premier build.
- Un dépôt sans commit ou sans application web ne s'ouvrait pas (`npm install` en erreur).
- Arrêter un build attend la fin de la copie de ses sources (test vocal parfois en échec).
- Le chef de projet et les chefs d'équipe attendaient le premier build du projet avant de
  lancer leur IA : le terminal restait sur le shell. Ils ne touchent pas au code, leur IA
  démarre maintenant tout de suite, le build tourne à côté.

- Un chef par équipe sous le chef de projet (ADR-0015) : chef d'équipe dev, design et
  marketing (Claude Code, Sonnet). Le chef de projet crée le chef de chaque équipe dont
  l'objectif a besoin ; le chef d'équipe crée et suit ses agents, puis rend compte au chef de
  projet, qui fait le relais entre équipes. L'IDE refuse qu'un chef crée un rôle hors de son
  équipe.
- Équipes du projet : cases à cocher en créant le chef de projet, ou depuis son badge
  « Chef de projet · équipes » (`PUT /api/teams`). Le chef de projet n'appelle que ces équipes.
- La frise groupe les agents par équipe, chaque chef en tête.
- À la voix : « Dis au chef design : … », « Demande au chef de l'équipe dev de … ». « Le chef »
  seul reste le chef de projet.

- Équipes design (designer UX, designer UI, rédacteur UX) et marketing (rédacteur, SEO,
  traducteur), à côté de l'équipe dev. Le chef de projet fait le relais : design, puis
  développement, tests, relecture et sécurité, puis marketing, selon ce que l'objectif demande.

- Équipe dev et chef de projet (ADR-0014). Un agent peut prendre un rôle : architecte,
  développeur front, développeur back, testeur, relecteur, sécurité. Le rôle choisit l'IA et le
  modèle, et l'IA reçoit ses consignes et sa tâche dès qu'elle est prête. Un projet peut
  modifier ces rôles ou en ajouter dans son dossier `.polyagent/`.
- Bouton « Chef de projet » : un agent Claude Code (Opus) qui reçoit l'objectif, propose un plan,
  attend votre « oui », puis crée et suit les agents de l'équipe. Il ne fusionne et ne pousse
  jamais.
- Écrire à un agent : « Dis au chef de projet : ajoute une page contact », « Demande au testeur
  de lancer les tests », « Réponds oui à l'agent 2 » (à la voix ou par écrit), ou
  `POST /api/agents/:id/message`. Un menu numéroté de Claude Code se répond par son numéro.

- Frise d'avancement sous la barre du haut : un point par agent, coloré selon ce qu'il attend
  de vous (rouge : son IA pose une question ou demande une autorisation ; orange : erreur de
  build ou conflit ; bleu : travaille ; vert : prêt à fusionner ; gris : au repos), et cinq
  traits pour l'étape atteinte (créé, modifie, build réussi, commité, fusionné). Le survol
  montre la tâche, la question posée et le dernier événement ; un clic va à l'agent. La frise
  défile quand il y a beaucoup d'agents, et un compteur « 1 attend » mène aux agents en rouge
  (ADR-0013).
- La voix dit quand un agent attend une réponse : « Pied : attend ta réponse : Voulez-vous… ».
- Travailler sur un dépôt existant : `MULTI_IDE_PROJECT=<dossier>`.
  Son historique, ses branches et son GitHub sont gardés. Le dossier de l'application web
  (`frontend/`…) est trouvé seul, ou donné par `MULTI_IDE_APP` (ADR-0011).
- Bouton « Ouvrir dans un onglet » dans l'aperçu : l'application de l'agent en grand, avec
  accès au backend du projet par le proxy `/api` de sa config Vite.
- Choix du terminal de chaque agent et des terminaux libres : PowerShell, Git Bash ou invite de
  commandes sous Windows ; bash, zsh… ailleurs. `GET /api/shells`.
- Choix du modèle de l'IA (`--model`, par exemple `opus` pour Claude Code). L'IA, le modèle et
  le terminal choisis sont proposés par défaut pour l'agent suivant.
- Bouton « Aide » : le principe de l'IDE et comment l'utiliser.
- Voix sans tenir de bouton (ADR-0012) : toucher « Parler » une fois, la phrase part quand on se
  tait ; maintenir la barre d'espace ; ou cocher « Dis Polyagent » pour que l'IDE écoute en
  permanence et réponde à « Dis Polyagent, fais-moi le point ». Après « Tu confirmes ? », un
  simple « oui » suffit.

### Corrigé

- Un build qui écrit dans `dist` au lieu de `MULTI_IDE_OUT_DIR` donne quand même un aperçu
  « dernière version construite ».
- Sur téléphone, les boutons du haut passent sur plusieurs lignes au lieu de sortir de l'écran.
- Voix plus rapide : la phrase part dès que le bouton est relâché au lieu d'attendre que le
  navigateur ferme sa reconnaissance ; « crée un agent » répond avant le premier build ; le point
  sur tous les agents tient en une phrase courte par agent ; la réponse est lue par une voix
  installée sur l'ordinateur quand il y en a une.

- Windows : l'IDE détecte qu'une IA tourne dans le terminal en cherchant les programmes lancés
  par PowerShell. Avant, il croyait toujours qu'une IA tournait et pouvait taper les erreurs de
  build dans un PowerShell nu.
- Windows : fins de ligne Unix forcées dans le dépôt et dans le projet des agents, pour que la
  résolution des conflits et les diffs se comportent comme sous macOS et Linux.
- Les chemins `.GIT/…` sont refusés comme `.git/…` par l'éditeur (macOS et Windows ne
  distinguent pas les majuscules).

### Ajouté

- Documentation : spécification (`docs/spec.md`), décisions d'architecture (`docs/adr/`),
  runbook (`docs/runbook.md`), roadmap (`docs/roadmap.md`), guide de test (`docs/tester.md`),
  ce changelog et `SECURITY.md`.

## Phase 8 : commande vocale (2026-10-08)

### Ajouté

- Bouton « Voix » : push-to-talk en français avec transcription en direct, ou commande écrite.
- Commandes : état des agents, création d'un agent avec l'IA et la tâche dites, commit, build,
  « montre-moi le nœud X » (schéma centré, fichier ouvert, élément encadré dans l'aperçu),
  fusion, push, annulation, suppression.
- Confirmation « oui » ou « non » avant fusion, push, annulation et suppression (60 s).
- Réponse lue à voix haute, désactivable.
- `POST /api/voice`.
- Éditeur Monaco chargé à la demande, avec enregistrement (bouton ou Ctrl+S) dans la branche de
  l'agent, et `PUT /api/agents/:id/file`.

### Corrigé

- Un numéro d'agent inexistant (« supprime l'agent 3 » avec un seul agent) est refusé au lieu
  de viser l'agent affiché.

## Phase 7 : replay et évaluation de Theia (2026-10-08)

### Ajouté

- Historique de chaque agent (builds, commits, messages renvoyés, conflits, fusions) stocké en
  commits sur `refs/multi-ide/history/<agent>`.
- Bouton « Historique » : timeline, lecture automatique, schéma, fichiers et aperçu à chaque
  étape (`/replay/:id/:n/`).
- `docs/evaluation-theia.md` : essai de Theia 1.76, recommandation de rester sur React + Vite
  avec Monaco.

## Phase 6 : boucle de correction, fusion et push (2026-10-08)

### Ajouté

- Erreurs de build et conflits tapés dans le terminal de l'agent quand son IA tourne, une fois
  par erreur, au plus 3 fois d'affilée. Case « Auto-correction ».
- « Fusionner » : `main` fusionnée dans la branche de l'agent, conflits envoyés à l'agent, puis
  fast-forward de `main` si le build est vert.
- Bouton `main · N` : dépôt distant et push, jeton `MULTI_IDE_GIT_TOKEN` jamais écrit sur
  disque ni affiché.

## Phase 5 : schéma relié à l'aperçu (2026-10-08)

### Ajouté

- Vue schéma React Flow : un nœud par fichier de `src/`, une arête par import relatif.
- `architecture.json` pour déclarer les fichiers prévus (« à faire »).
- Clic sur un nœud : fichier ouvert et éléments encadrés dans l'aperçu. « Pointer un élément »
  fait l'inverse.
- Zoom au survol des terminaux (désactivable).

## Phase 4 : aperçu live (2026-10-08)

### Ajouté

- Un serveur Vite par agent derrière `/live/:id/`, rechargement à chaud, éléments nouveaux mis
  en évidence. Il ne reçoit que les sources d'un build réussi.

## Phases 2 et 3 : agents, git et build (2026-10-08)

### Ajouté

- Agents : worktree et branche par agent, terminal avec l'IA choisie (Claude Code, Codex,
  Gemini CLI, Aider, autre commande) ou un agent factice.
- Diff, commit (refusé sans build vert), annulation, suppression.
- Build automatique après chaque série de modifications, sur une copie figée des sources.
- Aperçu qui garde la dernière version valide (`/preview/:id/`).

## Phases 0 et 1 : socle et terminaux (2026-10-07)

### Ajouté

- Monorepo pnpm (`shared`, `server`, `client`), ESLint, Prettier, Vitest, Playwright.
- Grille de terminaux xterm.js reliés à de vrais pty (node-pty) par WebSocket, 8 au maximum.
