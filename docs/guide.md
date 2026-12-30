# Guide : utiliser Polyagent

[English](en/guide.md) · **Français**

Ce que fait chaque partie de l'interface. Pour installer et lancer Polyagent :
[installation.md](installation.md) ; le comportement exact et l'API : [spec.md](spec.md).

## Lancer et choisir un projet

Au premier accueil, **Démarrage guidé** propose vos IA, GitHub, le suivi du travail,
le dossier des projets et les commandes vocales, puis enchaîne sur la création de votre projet.
Vous pouvez choisir **Configurer plus tard** et rouvrir l’assistant depuis l’accueil, ou depuis
**Réglages → Projet** (**Configuration guidée**). Les accès ajoutés
sont enregistrés dès leur validation. Git local suffit pour commencer.

Avec **Nouveau projet**, décrivez votre idée et vérifiez le nom du dossier, puis dites si elle est
prête (ADR-0076).

**L’idée est prête.** Choisissez le suivi (**Kanban intégré**, **Jira** ou **Sans tableau** ; pour
Jira, connectez le compte si besoin et prenez un projet existant), ajustez les équipes proposées et
l’IA, puis vérifiez le résumé.

**Oui, étudier mon idée d’abord.** Des agents de la Direction l’examinent, avec vos jetons :

1. Choisissez le suivi. L’étude démarre à la dernière étape et vos choix sont gardés (ADR-0077).
2. La page **Idées** montre ce que fait chaque agent, et vous y répondez à ses questions
   (ADR-0078). La première est souvent celle de Claude Code, qui demande s’il peut faire confiance au
   dossier : répondez pour tous les agents d’un coup. « Relancer » redémarre un agent arrêté,
   « Réveiller » un agent en veille.
3. Lisez l’étude dans la fiche de l’idée, puis choisissez : plus tard, un POC, ou **Lancer le
   projet**. Les équipes conseillées par l’étude sont cochées ; ajustez-les et choisissez l’IA
   (ADR-0079).

**Lancer le chef de projet et le directeur** est coché par défaut dès qu’une IA est prête : le chef
propose un plan et le directeur suit le projet dans l’onglet Direction. Sinon, vous pouvez les lancer
après la création. Le texte de votre idée est enregistré dans `docs/idee.md` et versionné dans le
dépôt. Gardez les clés et mots de passe hors de ce texte.

Chaque projet créé reçoit une documentation à compléter : `docs/spec.md`, `docs/adr/`,
`docs/roadmap.md`, `docs/runbook.md`, `docs/tutoriel.md` et `CHANGELOG.md` (ADR-0075). Avec Kanban
ou Jira, le chef propose plusieurs cartes et un premier sprint en brouillon au-dessus du tableau :
gardez, modifiez ou retirez chaque carte, puis créez-les. La première complète la documentation.

Depuis le tableau blanc, **Lancer le projet** reprend aussi les post-it et l’étude de l’idée.
Pour aller directement au formulaire de dépôt, choisissez **Création rapide** au début de
l’assistant. Ce raccourci conserve le fonctionnement avec le directeur.

Le raccourci « Polyagent » ou `pnpm demarrer` ouvre l'écran d'accueil : on y choisit le projet et
les agents à relancer (ADR-0060). Le logo Polyagent, en haut à gauche, y ramène sans arrêter les
agents, et un second clic sur le raccourci rouvre la page du Polyagent déjà lancé. On peut aussi donner le projet et l'objectif au lancement ; Polyagent crée alors le chef de
projet (Claude Code) et le directeur (onglet Direction) s'il n'y en a pas encore :

```bash
pnpm demarrer --projet C:/chemin/vers/mon-projet --objectif "…"
```

Sans `--objectif`, le chef lit la documentation et propose la suite. `--equipes dev,design` choisit les équipes,
`--sans-chef`, `--sans-directeur` et `--sans-navigateur` sautent ces étapes, `pnpm demarrer --aide` les liste.
`pnpm demarrer` sert la page compilée depuis le serveur (deux fois moins de mémoire, ADR-0023) ;
`--dev` garde le client Vite et son rechargement à chaud.
Avec `--projet`, les agents déjà là, chef compris, reprennent seuls leur conversation
(ADR-0020). Les autres onglets ouverts à l'arrêt, Direction comprise, reviennent aussi, leurs
aperçus en pause jusqu'à ce que vous les choisissiez (ADR-0027).

La première fois qu'on le choisit, le projet de démo (`templates/demo-app`) est créé dans
`.workspaces/project` et ses dépendances installées (une dizaine de secondes).

## Créer un agent

« + Nouvel agent » crée un agent : choisissez l'IA à lancer dans son terminal (Claude Code,
Codex, Gemini CLI, Aider, une autre commande, ou une IA de « Mes IA ») ou un agent factice pour
tester l'interface sans IA. Sans choix, l'agent prend la première IA prête de « Mes IA » (voir
plus bas). Codex sert votre abonnement ChatGPT tel quel, il suffit d'avoir lancé `codex login`
une fois ; OpenCode (libre, presque tous les modèles, dont ceux d'Ollama sur votre PC) demande
`opencode auth login` pour vos fournisseurs. Les CLI d'IA doivent être installées sur la machine
qui fait tourner le serveur. Le
modèle (`--model`) et le terminal (PowerShell, Git Bash…) se choisissent dans le même
formulaire. Le bouton « Aide » explique le principe ; « Demander au guide », en haut de l'aide,
ouvre une IA en lecture seule qui répond sur Polyagent et sur vos onglets (ADR-0028).

## Écrire à un agent

En bas de chaque terminal d'agent, le « bloc de discours » est l'endroit où écrire (ADR-0095). Cliquez
sur le terminal, ou laissez la souris dessus : le curseur s'y place seul.

- Entrée envoie, Maj+Entrée passe à la ligne. Votre brouillon reste, même si la page se recharge.
- Quand l'IA montre un choix, laissez le bloc vide : flèches, chiffres, Entrée et Échap lui vont
  directement. Un texte déjà commencé n'est pas envoyé ; « Répondre au choix » vous laisse répondre.
- Échap interrompt l'IA, Ctrl+C l'arrête, ou copie le texte sélectionné.
- Copier (ADR 0098) : sélectionnez à la souris, c'est copié (« Copié » s'affiche). Une commande que l'IA a
  coupée sur plusieurs lignes est recollée en une seule. Relisez-la avant de la lancer ailleurs.
- Coller : Ctrl+V, ou clic droit sur le terminal. Le texte arrive dans le bloc de discours.

## Travailler sur votre projet

Bouton « Réglages » (ou le nom du projet, en haut) : ouvrir un dépôt déjà cloné en parcourant
les dossiers du PC, cloner un de vos dépôts GitHub, ou créer un nouveau projet (l'assistant décrit
plus haut : application web React + Vite, ou dossier simple). L'IDE change de projet sans redémarrer et rouvre le dernier
choisi. L'onglet GitHub enregistre un jeton d'accès (vérifié, gardé dans le trousseau du
système, ADR-0055 : Gestionnaire d'identification sous Windows ; envoyé seulement à github.com)
pour cloner et pousser. Voir l'ADR 0016.

On peut aussi donner le dépôt au lancement ; il l'emporte alors au démarrage :

```bash
MULTI_IDE_PROJECT=C:/chemin/vers/mon-projet pnpm demarrer
```

Le dépôt est utilisé tel quel : historique, branches et GitHub gardés. L'IDE trouve le dossier
de l'application web (ici `frontend/`) et y installe les dépendances si besoin ; les worktrees
des agents vont dans `.workspaces/depots/<projet>/`. Voir l'ADR 0011.

## Équipe et chef de projet

- « + Nouvel agent », champ « Rôle » :
  - équipe dev : architecte, développeur front, développeur back, testeur, relecteur, sécurité ;
  - équipe design : designer UX (parcours et maquettes HTML), designer UI (style et
    accessibilité), rédacteur UX (textes de l'interface) ;
  - équipe marketing : rédacteur (page d'accueil, e-mails, publications), SEO, traducteur ;
  - équipe juridique : DPO (données personnelles et sensibles, RGPD), juriste IA (règlement
    européen sur l'IA), juriste licences, juriste marketing (allégations, prospection,
    cookies, mentions légales). Ils lisent les textes officiels par les serveurs MCP
    d'OpenLegi (Légifrance, EUR-Lex) quand un jeton est enregistré dans « Réglages », onglet
    OpenLegi, et rendent leurs avis dans `docs/juridique/` sans toucher au code ;
  - équipe recherche et innovation : veilleur (veille technologique sur le web), critique
    (avocat du diable), innovateur (propositions, prototype sur demande), coach de compétences
    (relit les fiches de rôle de toutes les équipes et propose des consignes et des skills
    plus solides dans `.polyagent/roles/` et `.claude/skills/`, appliqués seulement si vous
    fusionnez sa branche) ; rapports dans `docs/innovation/`.
- Le rôle choisit l'IA et le modèle (modifiables). L'IA trouve ses consignes et sa tâche dans
  `.polyagent/agent.md` de son worktree (jamais commité) et l'IDE lui dit de le lire dès
  qu'elle est prête.
- Bouton « Chef de projet » : un agent Claude Code (Opus) à qui l'on donne les équipes du
  projet (cases à cocher, modifiables ensuite depuis son badge) et un objectif, facultatif. Il
  lit d'abord la documentation du projet (README, CLAUDE.md ou AGENTS.md, `docs/` ou `doc/`) ;
  sans objectif, il dit où en est le projet et propose la prochaine étape. Il propose un plan,
  attend « oui » (son point passe au rouge), puis crée le chef de chaque équipe dont
  l'objectif a besoin et fait le relais entre elles : design, développement, puis marketing.
- Chaque équipe a son chef (Claude Code, Sonnet) : il crée les agents de son équipe, les suit,
  leur répond et les fait avancer dans l'ordre (par exemple architecte, développeurs,
  testeur, relecteur, sécurité), puis rend compte au chef de projet. Créé directement par
  vous, il propose son plan et attend votre « oui ».
- Les outils des chefs viennent d'un serveur MCP de Polyagent (`equipes`, `agents`,
  `creer_agent`, `message_agent`) : aucun ne peut commiter, fusionner ni pousser. L'IDE refuse
  qu'un chef d'équipe crée un rôle hors de son équipe (ADR-0015).
- La frise groupe les agents par équipe, chaque chef en tête.
- Parler à un agent : « Dis au chef de projet : … », « Dis au chef design : … », « Demande au
  testeur de … », « Réponds oui à l'agent 2 ». « Le chef » seul est le chef de projet.
- Avec les trois équipes, le chef de projet et ses trois chefs prennent déjà quatre
  terminaux : relevez la limite dans Réglages > Projet (12 par défaut, tous les onglets ensemble).
- Vos propres rôles : un fichier `.polyagent/roles/<id>.md` dans le dépôt du projet (même
  format que `packages/server/equipes/roles/`), qui remplace celui de Polyagent de même id ;
  vos équipes dans `.polyagent/equipes/<id>.json` (`chef` y désigne le rôle qui la mène).

## Mes IA

Dans Réglages > IA, « Ajouter une IA » : choisissez l'IA (Claude, Codex, OpenCode, DeepSeek, Kimi,
GLM, Ollama), puis par votre abonnement ou par une clé API. La clé est gardée dans le trousseau du
PC et n'est jamais réaffichée. Ajoutez-en autant que vous voulez, même deux comptes de la même
IA. L'ordre de la liste est celui du secours : quand une IA arrive au bout de son quota, l'agent
passe à la suivante. Les flèches changent l'ordre, « Mettre en pause » la met de côté sans
l'effacer.

- Les chefs choisissent l'IA et le modèle de chaque agent d'après la difficulté de sa tâche
  (grille ci-dessous), ou un autre avec une raison. Un modèle plus fort que la grille : le
  directeur vous prévient. Un modèle de pointe (comme Fable), ou le niveau 4 une fois le budget
  du jour dépassé : l'agent part avec le modèle de la grille et le bouton « Modèles à valider »
  vous demande « Oui » ou « Non ». L'escalade d'un agent toujours rouge au plus haut de la
  grille passe par la même demande.
- La grille (Réglages > IA, « Avancé : modèle par difficulté ») est tirée des modèles de votre
  première IA, rangés par tarif (Réglages > Coûts) ; un niveau que vous changez passe devant,
  « Revenir à la grille par défaut » l'efface.
- Données sensibles : Réglages > Projet > « IA permises » limite le projet, ou un rôle du
  projet, à certaines de vos IA. Ni les chefs, ni l'escalade, ni la bascule sur limite n'en
  sortent ; sans IA permise prête, rien n'est créé et un message vous prévient.

## Changer d'IA

Quand Claude Code ou Codex atteint sa limite d'usage, Polyagent donne la tâche à une autre IA
prête (la suivante de « Mes IA », parmi les IA permises) : même branche, mêmes
fichiers, avec une passation. Si l'ancienne IA ne répond plus, la nouvelle reçoit la fin de sa
conversation. L'IA à court de quota n'est plus choisie avant l'heure de retour
qu'elle a annoncée. Vous pouvez aussi changer l'IA d'un agent vous-même avec « IA : … » en bas
de son panneau, et un chef peut le faire pour confier un travail à l'IA qui le fait le mieux.
La frise de l'agent dit chaque changement.

Près de la fin d'un quota (90 % par défaut, Réglages > Projet), le nouveau travail passe déjà à
une autre IA. S'il n'en reste aucune de disponible, les agents de cette IA finissent leur tour,
écrivent leur passation et se mettent en veille, au lieu d'être coupés en plein travail ; ils
reprennent seuls au retour du quota, avec les messages reçus entre-temps (ADR-0073).

## Mémoire du projet

Chaque projet a une mémoire en Markdown, lisible par toute IA : `projet.md`, un carnet par agent,
une note par décision et par piège. Les agents y écrivent pendant leur travail, et Polyagent y
range chaque compte rendu et chaque passation. Une IA qui reprend une tâche (après un vidage de
contexte, ou une autre IA) la lit d'abord. Elle est dans le dossier de données du projet
(`.workspaces/depots/<projet>/state/memoire/`) : ouvrez ce dossier comme coffre dans Obsidian
pour la parcourir.

## Frise d'avancement

- Sous la barre du haut, un point par agent. Rouge : son IA pose une question ou demande une
  autorisation. Orange : erreur de build ou conflit. Bleu : elle travaille. Vert : commité,
  prêt à fusionner. Gris : au repos.
- Les cinq traits à côté du nom : créé, modifie, build réussi, commité, fusionné.
- Survol : tâche, question posée, étape et dernier événement. Clic : affiche l'agent.
- Beaucoup d'agents : la frise défile ; le compteur « 2 attendent » mène tour à tour aux agents
  en rouge.
- L'activité vient des hooks de Claude Code (ADR 0048) ; pour les autres IA, et au lancement
  avant le premier hook, de la sortie du terminal (ADR 0013).
- Chaque agent dit ce qu'il attend : « À valider par la personne » (réponse ou autorisation
  attendue, branche prête à fusionner, build abandonné) ou « Avance seule » (l'IA travaille, ou
  le membre attend son chef d'équipe). Le schéma du plan le reprend sur chaque étape, et le
  directeur le lit dans `point_projet` et `agents`. Rien ne se valide tout seul.
- Chaque agent affiche un badge de difficulté (1 à 4, bleu, jaune, orange, rouge) avec son
  modèle. `creer_agent` prend la difficulté ; le modèle vient de la grille (avec Claude : 1
  haiku, 2 et 3 sonnet, 4 opus), sauf si un modèle est demandé. Réglages > Coûts
  donne le tarif par modèle et le coût par niveau (étude : `docs/etude-difficulte-et-modele.md`).

## Bureau

Le bouton « Bureau », en haut, montre vos agents au travail dans un open space, à la place des terminaux
(ADR 0099). Cliquez-le de nouveau pour revenir aux terminaux ; rien ne s'arrête.

- Tous dans la même pièce. Le directeur est en costume sombre et cravate rouge, le chef de projet en
  costume gris ; les autres portent la couleur de leur équipe.
- À son bureau, il travaille ; son écran est rouge en cas d'erreur. La main levée, il attend votre
  réponse et sa question est écrite au-dessus de lui. Un dossier à la main, son travail est prêt à
  fusionner. Endormi (« z z »), sur le canapé ou à son bureau s'il est plein, il est en veille.
- Survolez quelqu'un : son nom, son rôle et ce qu'il fait s'écrivent en bas de la pièce.
- Le tableau blanc a une note par agent : bleu au travail, jaune en attente, rouge en erreur, vert prêt
  à fusionner. Au repos ou en veille, pas de note.
- Au repos, il se promène, prend un café, s'assoit, fait des tractions, discute ou joue au ping-pong : c'est un décor, il ne
  dépense rien. Le chat aussi : il ne représente aucun agent.
- L'horloge suit l'heure de votre PC ; de 20 h à 7 h, il fait nuit et les lampes s'allument.
- Cliquez quelqu'un pour ouvrir son terminal à côté et lui parler.

## Tableau, Jira et équipes métier

- Le tableau est une option (ADR-0072) : sur un projet sans cartes, le chef de projet vous demande
  une fois si vous voulez piloter avec cartes et sprints, et note la réponse dans la mémoire du
  projet. Avec « non », il travaille par objectifs, comme avant.
- Vue « Tableau » (ADR 0050, 0058) : Backlog, À faire, En cours, Tests, Relecture, À valider,
  Terminé. Les cartes viennent du découpage du chef de projet, par sprint ; il les prend une à une
  (`demarrer_carte`) et la carte suit le rôle de ses agents au travail. Un build rouge la renvoie
  En cours. Une carte n'arrive dans
  « Terminé » qu'après la fusion de sa branche et ses critères d'acceptation cochés. Le chef de
  projet la tient par ses outils MCP. Données : `tableau.json` du projet.
- Jira (ADR 0051), Cloud ou Server / Data Center : Réglages > Jira (adresse, compte, jeton ; le
  jeton reste sur le PC, jamais donné aux agents). Le tableau peut suivre un projet Jira, relu
  toutes les 2 minutes ; le statut et un commentaire sont écrits dans Jira, proposés ou
  automatiques selon le réglage.
- Équipes métier (ADR 0052, 0081) : juridique, design et marketing proposent des règles que les
  développeurs suivront, chacune avec sa source. Le directeur vous les présente (le chef de projet
  sans directeur) ; répondez-lui oui ou non, avec la raison d'un refus, qui part au coach des
  compétences de l'équipe. La vue « Métier » montre les règles validées, par équipe.
  Côté projet : une équipe déclarée `"metier": "ecrit"` les enregistre dans
  `docs/metier/decisions.md`, les autres les lisent (`"lit"`).

## Téléphone et thèmes

- Application installable (ADR 0053) : ajoutez Polyagent à l'écran d'accueil depuis la page
  compilée en HTTPS.
- De partout par Tailscale, jamais publié sur Internet : guide
  [`docs/telephone-tailscale.md`](telephone-tailscale.md). Chaque appareil reste à
  appairer par QR code.
- Notifications : la cloche de la barre du haut ; « Polyagent : <agent> vous attend », rien
  d'autre.
- Terminaux : glissez le doigt pour remonter dans la conversation (celle du directeur comprise).
- Voix : le volet se réduit en bulle (–), qui continue d'écouter et de parler, et s'agrandit (□).
  Le son ne joue qu'après un premier toucher de la page, et « Annonces vocales » se coche sur
  chaque appareil.
- Thèmes (ADR 0054) : Réglages > Apparence, Système, Sombre (par défaut), Clair, Coloré, Contraste élevé, au choix
  sur chaque appareil.

## Pause, Auto et agents finis

- Bouton « Pause » (puis « Reprendre »), hors onglet Direction : en pause, plus d'alerte « à
  l'arrêt » sur l'onglet ni d'envoi au directeur. La pause tombe quand un agent se remet au
  travail ; demandée pendant que des agents travaillent, elle tient jusqu'à leur arrêt.
- Bouton « Autonomie » (ADR 0085), choix « Kanban » : le directeur fait réaliser les cartes déjà sur le tableau, jusqu'à
  « À valider », et répond aux agents à votre place. Ses décisions et leurs raisons se lisent dans la
  fenêtre du bouton, où vous reprenez la main. Fusionner, pousser, supprimer, mettre en ligne,
  dépenser, clés, données personnelles et règles métier restent à vous.
- « Autonomie », choix « Projet complet » (ADR 0089) : vous donnez un but et des
  critères de fin, le directeur crée les cartes qu'il faut (le tableau peut être vide) et le chef de
  projet les suit. Elles portent « créée par le directeur » et se retirent d'un clic (« Retirer »).
  Une carte sur un sujet réservé vous est proposée en brouillon. Le directeur ne coche rien : vous
  dites si le but est atteint. Les jetons partent plus vite : mettez une limite.
- Dans l'onglet Direction, « Autonomie » (ADR 0096) liste les projets ouverts, « En autonomie » ou « À
  la main » : choisissez-en un, puis « Kanban » ou « Projet complet ».
- « Limite » (ADR 0097) arrête l'autonomie après un nombre de jetons ou d'heures : une valeur de la
  liste, ou « Libre… ». Les jetons comptés sont ceux des agents du projet, avec Claude Code.
- Bouton « Auto » (mode auto limité, ADR 0038) : éteint par défaut et après chaque
  redémarrage, avec une confirmation. Il répond « oui, cette fois » à la demande d'autorisation
  d'une commande Bash qui lit ou vérifie le projet, d'une liste courte lue mot à mot
  (`packages/server/src/auto-validation.ts`) : `pwd`, `ls`, `cat`, `git status`, `git diff`,
  `git log`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`… Jamais un caractère du
  shell (enchaîner, rediriger), une installation, une suppression, un push, un commit, un
  fichier à modifier ni internet. Chaque validation est écrite dans l'historique de l'agent et
  dans le journal du projet (info-bulle du bouton). Le reste remonte à la personne.
- Agent fini : branche fusionnée, ni commit ni fichier modifié en attente, au repos, sans
  question. Il n'est plus rebâti à la reprise et ne reçoit plus d'erreurs de build.
- Bouton « Fermer les finis (N) » : visible s'il y a au moins un agent fini. Après
  confirmation, supprime ces agents (dossier de travail, branche, conversation). Jamais le
  directeur ni un chef.
- Outil MCP `fermer_agent` : le directeur ferme un agent fini de n'importe quel projet, le chef
  de projet ceux de son projet, un chef d'équipe ceux qu'il a créés. Un agent pas fini est
  refusé avec la raison.
- Durée estimée : à chaque compte rendu, le temps où l'IA a réellement travaillé est gardé
  (`durees.json`). `point_projet`, `agents` et `creer_agent` donnent au directeur et aux chefs
  la médiane des tâches du même rôle et de la même difficulté. Sous 2 tâches comparables, pas
  d'estimation. Rien n'est affiché dans l'interface.

## IA arrêtée toute seule

Si l'IA d'un agent plante, son terminal revient au shell. En moins d'une minute, l'agent affiche « IA
arrêtée » (panneau et frise ; onglet du projet pour un chef de projet ou le directeur) et une
notification part, si elles sont activées. « Relancer l'IA », sous son terminal, la fait repartir dans
un nouveau terminal, sur sa conversation (Claude Code, Codex, OpenCode ; les autres repartent avec
leur rôle et leur tâche). Polyagent ne la relance jamais seul (ADR 0087).

## Boucle de correction, fusion et push

- Quand un build reste en échec quelques secondes, ses erreurs sont tapées dans le terminal de
  l'agent (une seule ligne préfixée par `[Multi-IDE]`), une fois par erreur différente et au
  plus 3 fois d'affilée. Rien n'est envoyé si le terminal est revenu au shell, pour ne jamais
  exécuter le message comme une commande. Case « Auto-correction » pour couper ce renvoi.
- Après un build réussi, si le projet a un script `test`, Polyagent lance `npm test` (2 minutes
  au plus). Des tests en échec ne bloquent pas l'aperçu, mais comptent comme un build rouge :
  leurs erreurs sont renvoyées (« Les tests échouent… ») avec les mêmes essais. Pas de commande
  à configurer : un projet met ses tests derrière `npm test`.
- Escalade : si le build ou les tests restent rouges après les 3 essais, l'agent passe au modèle
  du dessus et reçoit de nouveau 3 essais, même pour une erreur identique, mais seulement après
  un nouveau build de sa part. L'échelle est la grille des modèles par difficulté (niveaux 1 à
  4, sans doublon : `haiku → sonnet → opus` avec Claude). Au dernier modèle, l'agent demande le
  modèle de pointe (« Modèles à valider ») ; il s'arrête aussi s'il utilise un modèle hors de
  l'échelle. Le panneau de l'agent et la
  timeline notent le changement (« Build ou tests rouges : escalade X → Y »).
- Changer le modèle d'un agent Claude Code au repos relance l'IA sur sa conversation
  (`claude --continue --model X`), pour cette session seulement : Polyagent ne tape pas
  `/model`, qui enregistrerait le modèle comme défaut de toutes les futures sessions
  (`~/.claude/settings.json`). Un agent au travail, ou un changement en lot (Réglages > Coûts),
  prend le modèle à son prochain lancement ; l'escalade attend jusqu'à 60 s qu'il soit au repos.
- « Fusionner » demande une branche propre : commiter (ou annuler) d'abord les modifications de
  l'agent, sinon « Commitez ou annulez les modifications avant de fusionner ». La branche
  `main` est ensuite fusionnée dans la branche de l'agent. En cas de
  conflit, la fusion reste en cours et l'agent reçoit la liste des fichiers ; une fois les
  marqueurs résolus et le build vert, « Fusionner » termine. `main` n'avance qu'en
  fast-forward vers une branche qui compile.
- Bouton `main · N` en haut : adresse du dépôt distant et push de `main`. Pour pousser en
  https, enregistrer un jeton dans « Réglages », onglet GitHub (ou définir `MULTI_IDE_GIT_TOKEN`,
  jeton GitHub ou GitLab) : il est envoyé en en-tête HTTP, jamais écrit dans la config git ni
  affiché. `MULTI_IDE_REMOTE` règle l'adresse au
  démarrage.

## Historique et replay

- Chaque build devient une étape : un commit git sur une ref privée
  (`refs/multi-ide/history/<agent>`, jamais sur une branche) dont l'arbre est la copie exacte
  des sources construites. Git ne stocke qu'une fois les fichiers identiques.
- Les commits, fusions, conflits et messages renvoyés à l'agent sont aussi des étapes.
- La sortie des builds réussis est gardée dans `.workspaces/state/history/<agent>/<n>/dist`
  pour l'aperçu du replay ; une étape en échec montre la dernière version valide.
- Une étape ne compte comme changée que si le contenu d'un fichier change, pas son mode : les
  fichiers exécutables ne paraissent plus tous modifiés.
- Bouton « Historique » du panneau : timeline cliquable, lecture automatique, et le schéma,
  les fichiers et l'aperçu tels qu'ils étaient à l'étape choisie.
- Musique d'ambiance (note, en haut à droite, éteinte par défaut) : chaque agent au travail joue d'un
  instrument, avec les lignes de code qu'il écrit (ADR 0083). Le navigateur fabrique le son : ni IA,
  ni jeton. Un clic sur la note ouvre le curseur de volume et « Couper la musique ».
- « Rejouer la musique du projet » (note avec une flèche, en haut à droite) : tout l'historique du
  projet affiché, joué en une à trois minutes par les agents, ceux supprimés depuis compris. « Pause »
  et « Arrêter » sont dans la petite fenêtre, qui dit aussi qui joue.

## Éditeur

- Un clic sur un nœud ouvre le fichier dans Monaco, l'éditeur de VS Code (coloration,
  autocomplétion TypeScript, CSS, JSON). Il est chargé seulement à l'ouverture d'un fichier :
  le premier affichage de l'IDE ne grossit pas.
- Les modifications s'enregistrent dans la branche de l'agent (bouton ou Ctrl+S) puis passent
  par le même build que celles de l'agent. Dans l'historique, l'éditeur est en lecture seule.
- Pourquoi pas Theia : voir `docs/evaluation-theia.md`.

## Commandes vocales

La voix suit la langue de la page (ADR-0086). En anglais, dites par exemple « Merge agent 2 » ou « Tell
the project lead: … ». Piper ne parle que français : en anglais, c'est le navigateur qui lit, ou OpenAI.

- Bouton « Voix », puis au choix :
  - toucher « Parler » une fois et parler : la phrase part quand on se tait (ou maintenir le
    bouton et relâcher) ;
  - maintenir la barre d'espace, n'importe où sauf dans un champ, un terminal ou l'éditeur ;
  - cocher « Dis Polyagent » : l'IDE écoute en permanence et répond à « Dis Polyagent, fais-moi
    le point », même panneau fermé. Chrome envoie alors le son du micro à son service tant que
    la case est cochée (ADR 0012). La musique d'ambiance joue alors très bas, et presque plus
    dès que vous parlez. Rien n'écoute sur l'écran d'accueil : il faut un projet ouvert.
- Annonces vocales (ADR 0037) : case « Annonces vocales », décochée par défaut. Polyagent dit
  à voix haute, en phrases fixes, un compte rendu, une question d'agent ou un projet à l'arrêt.
  Les questions passent en premier ; une phrase à la fois, rien pendant que vous parlez.
- « Écouter ma réponse », décochée par défaut : après une question dite à voix haute, le micro
  s'ouvre seul et ce que vous dites part à l'agent qui a posé la question, même dans un autre
  projet.
- Outil `parler` du directeur : une ou deux phrases à voix haute (300 caractères au plus) ; avec
  `attendre_reponse`, c'est une question et la réponse parlée arrive dans son terminal.
- Réglages > Voix (ADR 0039) choisit qui lit : le navigateur (gratuit, repli), Piper (voix
  locale du service `voix` de la pile Docker, si `POLYAGENT_VOIX_URL` est donné ; voir
  `docs/installation-docker.md`) ou OpenAI (`gpt-4o-mini-tts`, avec votre clé, voix au choix).
  La clé reste sur le serveur. Avec OpenAI, les phrases dites quittent le PC. « Essayer la
  voix » lit une phrase et dit ce qui ne va pas.
- Les mots s'affichent pendant qu'on parle (avec Whisper : « Transcription… » une fois la phrase
  dite). On peut aussi écrire la commande dans le champ à côté.
- Réglages > Voix choisit aussi qui écoute (ADR-0070) : la reconnaissance du navigateur (par
  défaut ; Chrome, Edge, Safari, pas Firefox), Whisper local (service `voix` de la pile Docker,
  gratuit, la voix ne quitte pas le PC) ou Whisper d'OpenAI (`gpt-4o-transcribe`, avec votre clé,
  le plus juste sur les noms). Whisper reçoit les noms des agents du projet, ce qui les fait mieux
  reconnaître. « Dis Polyagent » reste entendu par le navigateur.
- La réponse est affichée et lue à voix haute (case « Réponse parlée » pour couper la voix).
- Par défaut, ce que vous dites va au **directeur** (ADR-0071), qui comprend les phrases libres
  et vous répond à voix haute ; sa question ouvre le micro pour votre réponse : une vraie
  conversation, même avec « Annonces vocales » décoché. Sans directeur lancé, ou en commençant
  par « commande » (« Commande : fusionne cadran »), ce sont les commandes rapides ci-dessous.
  Réglages > Voix > « Ce que je dis va au directeur » pour revenir aux seules commandes.
- Chaque option du panneau vocal a son infobulle (« ⓘ ») : passer la souris dessus.
- Commandes rapides comprises :
  - « où en est l'agent 2 », « fais le point » : état du build, fichiers et commits ;
  - « crée un agent avec Claude pour ajouter une page de contact » (Claude Code, Codex,
    Gemini, Aider, ou « agent factice ») ;
  - « montre-moi le nœud liste de tâches » : centre le schéma, ouvre le fichier et
    l'encadre dans l'aperçu ;
  - « commite l'agent 1 », « relance le build » ;
  - « fusionne l'agent 1 », « pousse sur GitHub », « annule les modifications de l'agent 2 »,
    « supprime l'agent 3 » : ces actions demandent « oui » ou « non » avant de s'exécuter
    (la demande expire au bout d'une minute).
- Un agent se désigne par son numéro (« l'agent 2 », « le deuxième »), par son nom, ou pas du
  tout : c'est alors celui affiché dans l'aperçu.
- L'interprétation se fait côté serveur par des règles simples (`packages/server/src/voice.ts`)
  : rapide, hors ligne et prévisible. Elle pourra être confiée à un modèle d'IA plus tard pour
  des demandes plus libres.

## Schéma

- Chaque fichier de `src/` est un nœud, chaque import relatif une arête.
- L'agent peut déclarer l'architecture prévue dans `architecture.json` à la racine de son
  worktree : `{ "nodes": [{ "file", "label", "description", "parent" }] }`. Les fichiers
  déclarés mais pas encore créés apparaissent « à faire », en pointillés.
- États : à faire (fichier absent), en cours (modifié depuis le dernier build réussi),
  erreur (cité dans les erreurs du build), terminé.
- L'aperçu live ajoute `data-mide-src="fichier:ligne"` aux éléments JSX ; l'IDE et l'aperçu
  dialoguent par `postMessage` pour relier un nœud à ses éléments et un élément à sa ligne.
- Trois vues : « Projet » (tout le projet et ce que chaque agent y change), « Plan » (les
  étapes du plan validé par le chef de projet, leur équipe, leurs agents et leur état) et
  « Agent ». Un plan publié par le chef de projet (`publier_plan`) ouvre la vue Plan (ADR-0018).
- Dans la vue « Plan », un anneau vert tourne sur l'étape dont un agent travaille, un encart dit
  « À valider par la personne » ou « Avance seule », et une étape s'agrandit (×1,6) quand la
  souris reste 3 secondes dessus (réglage « Zoom au survol », comme pour les terminaux).
- Les boutons « Schéma » et « Aperçu » de la barre du haut affichent ou masquent chacun sa
  partie ; le choix est gardé dans le navigateur.
