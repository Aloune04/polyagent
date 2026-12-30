# Installer et tester Polyagent

[English](en/installation.md) · **Français**

L'installation pas à pas sur Windows, macOS et Linux, puis deux façons de tester : lancer les tests automatiques (quelques minutes, aucune action), ou
suivre le parcours manuel ci-dessous pour voir chaque fonction de ses yeux (environ 20 minutes).

Il faut un ordinateur (macOS, Windows ou Linux). Le serveur tourne sur cet ordinateur et
n'accepte que les connexions locales ; un téléphone appairé peut s'y joindre (Réglages >
Téléphone, voir [telephone-tailscale.md](telephone-tailscale.md)). Polyagent est utilisé au
quotidien sous Windows et vérifié sous Linux par la CI ; macOS n'a pas été essayé : un souci est
à signaler.

## Installer et lancer

### Le plus simple : le script d'installation

Il faut seulement git (sous Windows, [Git for Windows](https://git-scm.com/download/win), options
par défaut).

1. Récupérer Polyagent.

   ```bash
   git clone https://github.com/Aloune04/polyagent.git
   ```

2. Lancer l'installation, une seule fois :
   - **Windows** : double-clic sur `installer.cmd`, dans le dossier `polyagent` ;
   - **Linux, macOS** : dans un terminal, `cd polyagent` puis `./installer.sh`.

   Le script installe ce qui manque, en demandant avant chaque étape : Node 22 (dans un dossier à
   lui, s'il n'est pas déjà sur le PC), pnpm, les dépendances, sous Linux un compilateur (avec le
   mot de passe administrateur), et Claude Code. Comptez 1 à 6 minutes. On peut le relancer sans
   risque.

3. Ensuite, à chaque fois : le raccourci **Polyagent** (bureau ou menu des applications). La
   page s'ouvre sur l'écran d'accueil. La première fois, le **démarrage guidé** propose de
   connecter vos IA, GitHub et Jira ; « Configurer plus tard » la passe. Pour un premier essai
   sans jeton dépensé : « Ouvrir un projet » › « Projet de démo ». Pour arrêter : fermer la
   fenêtre du terminal ou Ctrl+C dedans.

Pour vous connecter à Claude Code : tapez `claude` une fois dans un terminal. Après une mise à
jour (`git pull`), relancez le script.

Les étapes à la main, si le script bloque ou pour savoir ce qu'il fait :

### Sur un PC Windows, à la main

Une seule fois :

1. Installer [Node.js 22 LTS](https://nodejs.org) (installateur `.msi`, options par défaut ; la
   case « outils pour les modules natifs » n'est pas nécessaire) et
   [Git for Windows](https://git-scm.com/download/win) (options par défaut).
2. Ouvrir **PowerShell** (menu Démarrer, taper « PowerShell ») et autoriser les scripts
   installés sur le PC, dont ceux de npm et des CLI d'IA. Répondre « O » à la question :

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

3. Toujours dans PowerShell :

   ```powershell
   npm install -g pnpm@10
   cd $HOME
   git clone https://github.com/Aloune04/polyagent.git
   cd polyagent
   pnpm install
   ```

4. Pour de vrais agents (facultatif : les agents factices suffisent pour découvrir
   l'interface), installer Claude Code puis s'y connecter une fois :

   ```powershell
   irm https://claude.ai/install.ps1 | iex
   claude
   ```

   L'installateur met `claude.exe` dans `%USERPROFILE%\.local\bin`. S'il dit que ce dossier
   manque au PATH, l'y ajouter pour vos propres terminaux ; ceux de Polyagent le trouvent de
   toute façon.

Ensuite, à chaque fois, dans PowerShell : `cd $HOME\polyagent` puis `pnpm demarrer`. La page
s'ouvre sur http://localhost:4000, sur l'écran d'accueil : rien ne tourne avant le choix d'un
projet. La première fois, suivez le démarrage guidé ou choisissez « Configurer plus tard ».
Pour un premier essai sans jeton dépensé : « Ouvrir un projet » › « Projet de démo » (une dizaine
de secondes la première fois). Ensuite, « Agents à relancer » dit qui repart avec un projet repris :
par défaut ses chefs, avec de vrais jetons dépensés ; **Aucun** ne relance rien. Pour arrêter :
Ctrl+C dans PowerShell.

Pour travailler sur le code de Polyagent : `pnpm dev`, puis http://localhost:5173.

Si Windows demande d'autoriser Node.js dans le pare-feu, « Annuler » suffit : tout reste sur le
PC.

### Sur macOS ou Linux, à la main

Une seule fois : installer [Node.js 22](https://nodejs.org) et git (`xcode-select --install`
sur macOS ; sous Linux, aussi `build-essential` et `python3` pour compiler `node-pty`). Le Node
des dépôts d'une distribution est souvent trop ancien : vérifier `node --version` (22 ou plus).

Puis dans un terminal :

```bash
corepack enable          # sinon : sudo corepack enable, ou npm install -g pnpm@10
git clone https://github.com/Aloune04/polyagent.git
cd polyagent
pnpm install
curl -fsSL https://claude.ai/install.sh | bash   # facultatif : Claude Code, pour de vrais agents
```

Ensuite, à chaque fois : `pnpm demarrer`, puis choisir un projet sur l'écran d'accueil
(http://localhost:4000). La première fois, « Démarrage guidé » aide à connecter vos
outils ; rien ne vous y oblige. Pour un premier essai : « Ouvrir un projet » › « Projet de démo ».

### Sur un de vos dépôts (par exemple mon-projet)

Lancer `pnpm demarrer` comme d'habitude, choisir un projet sur l'écran d'accueil, puis bouton
« Réglages » :

- [ ] Onglet GitHub : coller un jeton (lien « Generate new token » dans la fenêtre,
      permission Contents en « Read and write »), « Enregistrer » : « Jeton enregistré …abcd
      pour le compte votre-compte ». Fermer et rouvrir : le jeton n'est jamais réaffiché.
- [ ] Onglet Projet, « Ouvrir un dossier » : la liste montre `C:\projets`, les dépôts ont un
      badge « dépôt git ». Toucher `mon-projet`, « Ouvrir mon-projet ».
- [ ] Ou « Cloner depuis GitHub » : choisir `votre-compte/mon-projet` dans « Vos dépôts
      GitHub », « Cloner et ouvrir ».
- [ ] Accueil (logo en haut à gauche), « Nouveau projet » : décrire une idée, nom `essai-guide`,
      « Application web prête à personnaliser », « Sans tableau », garder les équipes, décocher
      « Lancer le chef de projet et le directeur » (sinon de vrais jetons sont dépensés). Le projet s'ouvre dans un onglet, sans
      agent, avec l'idée dans `docs/idee.md` ; un bandeau propose de lancer le chef.
- [ ] « Nouveau projet » › « Création rapide », nom `essai-web`, « Application web » : le projet est
      créé dans `C:\projets\essai-web` et s'ouvre, un agent factice y construit son composant. Puis
      `essai-vide`, « Vide » : l'agent affiche « Sans build » et l'aperçu explique pourquoi.
- [ ] Relancer `pnpm demarrer` : l'écran d'accueil propose le dernier projet choisi. « Rouvrir › Projet de démo »
      revient à la démo, les agents du projet quitté reviennent quand on le rouvre.

Le nom du dépôt s'affiche en haut et la première fois l'IDE
installe les dépendances de `frontend/`. Les agents travaillent sur des branches `agent/*` du
dépôt ; « Fusionner » avance `main` dans le dossier du dépôt, et le bouton `main · N` pousse sur
GitHub.

- [ ] Nouvel agent « Shell seul » : son build passe, l'aperçu montre la page de connexion, le
      schéma montre les fichiers de `frontend/src`.
- [ ] Cliquer le nœud « Connexion », changer le titre dans l'éditeur puis Ctrl+S : l'aperçu
      suit.
- [ ] « Ouvrir dans un onglet » : l'application s'ouvre en grand. Avec le backend démarré
      (`docker compose up -d` dans mon-projet), les appels `/api` l'atteignent.

## Tests automatiques

```bash
pnpm test                                  # serveur, environ 15 secondes
pnpm exec playwright install chromium      # une seule fois
pnpm test:e2e                              # parcours complets dans un navigateur, environ 3 minutes
```

Résultat attendu : tous les tests passent (plus de 500 côté serveur, une soixantaine côté
navigateur). Ces tests ne touchent pas à un Polyagent ouvert. Sous Windows, plusieurs tests
serveur échouent (ils lancent `bash`, que `node-pty` ne trouve pas) : pour vérifier comme la
CI, sous Linux, `docker compose run --rm --build verifications`.

## Parcours manuel

Les agents factices imitent une IA : pas besoin de Claude Code ni d'abonnement pour ces étapes.
Cocher au fur et à mesure.

### 1. Terminaux

- [ ] Sous Windows, le menu à côté de « + Terminal » propose PowerShell, Git Bash et l'invite
      de commandes : chaque nouveau terminal s'ouvre avec le type choisi.

- [ ] « + Terminal » trois fois : trois terminaux indépendants s'ouvrent.
- [ ] Taper `echo bonjour` dans l'un : la réponse n'apparaît que dans celui-là.
- [ ] Fermer un terminal avec sa croix.

### 2. Un agent qui construit un composant

- [ ] « + Nouvel agent », nom `Liste`, tâche `Ajouter une liste de tâches`, IA « Agent factice :
      ajoute un composant », puis « Créer l'agent ».
- [ ] Le terminal de l'agent montre ce qu'il écrit. Le badge passe par « Build en cours » puis
      « Build réussi ».
- [ ] « Aperçu » : la liste « Tâches » apparaît et se remplit (« Créer le schéma », « Brancher
      l'aperçu », « Ajouter la voix ») sans recharger toute la page.
- [ ] Onglet « Schéma » : le nœud « Liste de tâches » est d'abord « À faire » en pointillés,
      puis « Terminé ».

### 3. Une erreur corrigée toute seule

- [ ] Nouvel agent `Compteur`, IA « Agent factice : erreur puis correction ».
- [ ] Le badge passe à « Erreur de build » avec une erreur `TS2345`. L'aperçu garde la
      dernière version qui marchait.
- [ ] « Diff et commit » : le bouton « Commiter » est grisé tant que le build échoue.
- [ ] Quelques secondes plus tard, le terminal de l'agent reçoit une ligne `[Multi-IDE]` avec
      l'erreur. L'agent corrige, le build repasse au vert, et l'aperçu affiche « Clics : 0 ».

### 4. Schéma, éditeur et aperçu reliés

- [ ] Panneau de l'agent `Liste`, vue « Agent » du schéma : clic sur le nœud « Liste de tâches ».
      Le fichier s'ouvre dans l'éditeur et la liste est encadrée en orange dans l'aperçu.
- [ ] « Pointer un élément », puis clic sur un élément de l'aperçu : le fichier s'ouvre à la
      bonne ligne.
- [ ] Dans l'éditeur, remplacer `Ajouter la voix` par `Tester la voix`, puis Ctrl+S (ou
      « Enregistrer ») : un build part et l'aperçu affiche le nouveau texte.

### 5. Commit, fusion et conflit

- [ ] Pour chaque agent : « Diff et commit », relire, « Commiter ».
- [ ] « Fusionner » sur `Liste` et accepter : le bouton du haut passe à `main · 2`.
- [ ] « Fusionner » sur `Compteur` : les deux agents ont modifié `src/App.tsx` au même endroit,
      donc un conflit s'affiche et part dans le terminal de l'agent, qui le résout.
- [ ] Quand le build est vert, « Fusionner » à nouveau : `main` contient la liste et le compteur.

### 6. Push

Sans toucher à GitHub, avec un dépôt local qui joue le rôle du serveur :

- [ ] Dans un terminal : `git init --bare ~/polyagent-essai.git`
- [ ] Bouton `main · N`, adresse `~/polyagent-essai.git` en chemin complet (par exemple
      `/Users/<toi>/polyagent-essai.git`), « Enregistrer », puis « Pousser » : message de
      réussite, puis « Déjà à jour ».

Avec un vrai dépôt GitHub vide : enregistrer un jeton dans « Réglages », onglet GitHub (droit
« Contents : read and write » sur ce dépôt), puis mettre son adresse `https://github.com/...git`.

### 6 bis. Frise d'avancement

- [ ] Créer un agent avec « Agent factice : pose une question » : sous la barre du haut, son
      point passe au bleu puis au rouge, et le compteur « 1 attend » apparaît.
- [ ] Survoler le point : la bulle montre la tâche et la question « Voulez-vous que j'ajoute
      aussi un lien vers l'aide ? (o/n) ».
- [ ] Taper `o` puis Entrée dans le terminal de l'agent : le point quitte le rouge et le
      compteur disparaît.
- [ ] « Diff et commit », commiter : le point devient vert et le quatrième trait s'allume.
- [ ] Avec beaucoup d'agents (ou sur téléphone), la frise défile de côté.

### 6 ter. Équipe et chef de projet

- [ ] « + Nouvel agent », Rôle « Développeur front » : l'IA passe à Claude Code et le modèle à
      `sonnet`. Avec un agent factice, le panneau montre le badge « Développeur front ».
- [ ] Avec Claude Code installé : rôle « Testeur », une tâche. Dès que Claude Code est prêt,
      une ligne « [Polyagent] Tu es Testeur… » s'écrit dans son terminal et il commence.
      `git status` dans son dossier ne montre pas `.polyagent/agent.md`.
- [ ] Bouton « Chef de projet », un objectif (par exemple « Ajouter une page contact »). Il
      propose un plan qui finit par « Je lance ce plan ? (o/n) » et son point passe au rouge.
      Répondre `o` : il crée les agents, qui apparaissent dans la frise.
- [ ] Bouton « Chef de projet » sur mon-projet, objectif laissé vide : il lit README,
      CLAUDE.md et `doc/` (ADR, proposition d'architecture), résume où en est le projet,
      propose une à trois prochaines étapes et un plan pour la première, puis « (o/n) ».
- [ ] Juste après « Créer », la ligne `claude --model opus …` s'écrit dans le terminal du chef
      sans attendre le build (la carte passe directement à « démarrage de l'IA »).
- [ ] Une IA absente (« Autre commande… » : `ia-absente`, rôle Testeur) : le panneau dit en
      rouge qu'elle n'a pas démarré, la carte affiche « Une IA n'a pas démarré ».
- [ ] À la voix ou par écrit : « Dis au chef de projet : où en est l'équipe ? » : la phrase
      s'écrit dans son terminal.
- [ ] Un agent sans IA (shell seul) : « Dis à <son nom> bonjour » est refusé.
- [ ] Le champ « Rôle » propose les équipes dev, design et marketing, dans cet ordre, chacune
      avec son chef en tête.

### 6 quater. Un chef par équipe

- [ ] Bouton « Chef de projet » : la création montre « Équipes du projet », trois cases
      cochées. Décocher « Équipe marketing », créer.
- [ ] Badge « Chef de projet · équipes » dans son panneau : la case marketing est décochée.
      La recocher, « Enregistrer ».
- [ ] Avec Claude Code : objectif « Ajouter une page contact », répondre `o` au plan. Le chef
      de projet crée « Chef d'équipe design » puis « Chef d'équipe dev » ; chacun crée ses
      agents sans redemander. La frise les groupe : DESIGN, DEV, chaque chef en tête.
- [ ] Quand le chef design a fini, une ligne « [Chef d'équipe design] … » arrive dans le
      terminal du chef de projet, qui la relaie au chef dev.
- [ ] À la voix : « Dis au chef design : où en sont les maquettes ? » : la phrase s'écrit dans
      le terminal du chef design. « Dis au chef : … » va au chef de projet.
- [ ] Un « Chef d'équipe dev » créé à la main (sans chef de projet) propose son plan et attend
      « (o/n) ».
- [ ] Pendant les créations, la carte « Création de l'équipe en cours… » en bas à gauche liste
      chaque membre par équipe avec sa fonction et son étape (premier build, démarrage de
      l'IA), puis « L'équipe est prête ». Cliquer un nom va à son panneau.
- [ ] « + Nouvel agent », taper un nom, cliquer à côté : la fenêtre reste. Échap, rouvrir : la
      saisie est revenue. « Annuler » l'efface.

### 6 quinquies. Équipes juridique et innovation

- [ ] « Réglages », onglet OpenLegi : un faux jeton est refusé ; le vrai (compte openlegi.fr,
      sources Légifrance et EUR-Lex activées) affiche « Jeton enregistré …1234 ».
- [ ] « + Nouvel agent », rôle DPO : « Sources OpenLegi : Légifrance, EUR-Lex. » ; sans jeton,
      le message est rouge.
- [ ] Avec Claude Code et le jeton : un DPO avec la tâche « Inventaire des données
      personnelles ». Dans son terminal, `/mcp` montre `legifrance` et `eurlex` connectés ; il
      cite des articles avec leur lien et écrit `docs/juridique/avis-dpo.md`.
- [ ] Rôle Veilleur : il cherche sur le web sans demander la permission à chaque recherche et
      écrit `docs/innovation/veille-AAAA-MM-JJ.md` avec ses sources datées.
- [ ] Rôle Coach de compétences, tâche « Renforcer le testeur » : il lit
      `.polyagent/roles-actuels/roles/testeur.md` et commite `.polyagent/roles/testeur.md` et
      `docs/innovation/competences.md`. Après fusion, le rôle Testeur prend la nouvelle fiche
      (« Rôle » dans « + Nouvel agent »).
- [ ] Chef de projet avec les cinq équipes cochées, objectif « Ajouter un formulaire de
      contact » : son plan appelle le juridique (DPO) pour les données du formulaire.

### 6 sexies. Plan validé, vue Projet, Schéma et Aperçu

- [ ] Bouton « Schéma » de la barre du haut : le schéma disparaît, l'aperçu prend la place.
      « Aperçu » : le panneau disparaît. Recharger la page : le choix est gardé. Les remettre.
- [ ] Icône plein écran du schéma (à droite de Projet / Plan / Agent) : le schéma prend
      toute la page ; Échap ou l'icône de retour le remet à côté des terminaux. Même chose
      pour l'aperçu (icônes à droite de « Recharger »).
- [ ] Icône « Réduire » : le schéma devient un petit carré dans le coin en bas à droite, qui
      reste à jour. Réduire aussi l'aperçu : les terminaux prennent toute la largeur. Toucher
      un carré : il revient à sa taille normale. Recharger la page : les tailles sont gardées.
- [ ] Barre du haut : quatre groupes (projet, agents, affichage, terminal) et des icônes pour
      la voix, le zoom, les réglages et l'aide. La flèche à côté de « + Terminal » ouvre la
      liste des terminaux.
- [ ] Avec Claude Code : chef de projet, objectif « Ajouter une page contact », répondre `o`.
      Le schéma s'ouvre sur la vue « Plan » : une case par étape, colorée par équipe, « À
      faire » puis le nom des chefs et agents, et l'état qui suit leur travail.
- [ ] Cliquer le nom d'un agent dans une étape : l'aperçu montre cet agent.
- [ ] Vue « Projet » : les fichiers que chaque agent modifie portent son nom, les fichiers
      annoncés par le plan sont « À faire » en pointillés. Un clic ouvre le fichier.
- [ ] Après une fusion, l'étape passe « Terminée » et la progression avance.

### 6 septies. Outils des rôles

- [ ] Réglages, onglet « Outils » : huit serveurs, « En ligne » ou « Prêt » ; « Il faut uv »
      pour Semgrep et arXiv si uv n'est pas installé.
- [ ] Copier la commande d'un plugin (par exemple code-review) et la lancer une fois dans un
      terminal : `claude plugin list` le montre.
- [ ] Avec Claude Code, un Développeur front : `.polyagent/agent.md` a une section « Tes
      outils » avec l'adresse de l'aperçu. Dans son terminal, `/mcp` montre context7,
      playwright et chrome-devtools connectés. Lui demander un audit Lighthouse de l'aperçu.
- [ ] Un Testeur : il ouvre l'aperçu avec Playwright et lance un audit d'accessibilité.
- [ ] Un DPO : `.claude/skills/verifier-citations-juridiques/` existe dans son worktree, et
      son avis finit par une section « Références vérifiées ».

### 7. Historique

- [ ] « Historique » dans le panneau d'un agent : une timeline des étapes apparaît.
- [ ] Cliquer une ancienne étape : schéma, fichiers et aperçu reviennent à ce moment-là
      (l'éditeur est en lecture seule).
- [ ] Lecture automatique : la construction se rejoue.

### 8. Voix

- [ ] Bouton « Voix » (autoriser le micro). Toucher « Parler » une fois, dire « Où en est
      l'agent 1 ? », puis se taire : la phrase part seule, la réponse s'affiche et se fait
      entendre.
- [ ] Maintenir « Parler », parler, relâcher : la phrase part au relâchement.
- [ ] Cliquer à côté des terminaux, maintenir la barre d'espace, dire « Fais-moi le point »,
      relâcher. Dans un terminal, la barre d'espace tape toujours un espace.
- [ ] Cocher « Dis Polyagent », fermer le panneau, dire « Dis Polyagent, fais-moi le point » :
      le panneau s'ouvre et répond. Une phrase sans « Polyagent » ne fait rien. Si le mot n'est
      pas reconnu, noter ce qui s'affiche à la place.
- [ ] « Montre-moi le nœud liste de tâches » : le schéma se centre et le fichier s'ouvre.
- [ ] « Fusionne l'agent 1 » : l'IDE demande confirmation. Répondre « non » : rien ne se passe.
- [ ] Écrire une commande dans le champ à côté du bouton, puis Entrée : même résultat.
- [ ] « Supprime l'agent 9 » : refusé, il n'y a pas d'agent 9.

### 9. Une vraie IA

Il faut la CLI installée et connectée sur l'ordinateur (par exemple `claude` pour Claude Code).

- [ ] Nouvel agent avec « Claude Code » et une tâche, par exemple : « Ajoute une page de
      contact avec un formulaire nom, e-mail et message ».
- [ ] Suivre le terminal, le schéma et l'aperçu pendant qu'elle travaille. Si un build échoue,
      l'erreur lui est renvoyée automatiquement.
- [ ] Si le projet a un script `test` qui échoue : l'aperçu se met à jour, mais le panneau liste
      les tests en échec et l'agent reçoit « Les tests échouent… ».
- [ ] Après 3 renvois sans succès, la timeline note « Build ou tests rouges : escalade X → Y »,
      le panneau affiche le nouveau modèle, et l'agent reçoit de nouveau ses essais.

### 9 bis. Tableau, Jira et équipes métier

- [ ] Vue « Tableau » : les cartes du plan validé sont là ; déplacer une carte ; « Terminé »
      refusé tant que sa branche n'est pas fusionnée et ses critères pas cochés.
- [ ] Réglages > Jira, avec un site d'essai : « Tester la connexion » ; le tableau suit un
      projet Jira ; un changement de statut est écrit dans Jira (ou proposé, selon le réglage).
- [ ] Vue « Métier » : les décisions d'une équipe métier, avec leurs sources ; en valider une,
      en refuser une avec une raison (elle part au coach des compétences).

### 9 ter. Téléphone et thèmes

- [ ] Réglages > Apparence : Clair, Coloré, Contraste élevé, puis Système ; le terminal et l'éditeur
      suivent ; le choix tient après rechargement.
- [ ] Avec Tailscale (`docs/telephone-tailscale.md`) : publier, appairer le téléphone, ajouter
      Polyagent à l'écran d'accueil ; la cloche, puis un agent qui pose une question : « <agent>
      vous attend » arrive sur le téléphone.

### 10. Mobile et redémarrage

- [ ] Réduire la fenêtre à la largeur d'un téléphone (ou mode appareil des outils de
      développement) : tout passe sur une colonne.
- [ ] `pnpm demarrer --projet C:/projets/mon-projet` : le serveur démarre, le chef de
      projet est créé (Claude Code démarre dans son terminal), la page s'ouvre dans le
      navigateur. Ctrl+C arrête tout ; relancer la même commande : pas de second chef, celui-ci
      reprend sa conversation.
- [ ] Ctrl+C dans le terminal de `pnpm demarrer`, relancer puis « Reprendre la dernière session » : les agents
      reviennent avec leurs fichiers, et leur IA redémarre seule dans leur terminal. Un agent
      Claude Code reprend sa conversation (`claude --continue` tapé dans son terminal, il se
      souvient de ce qu'il faisait) ; une autre IA reçoit à nouveau son rôle et sa tâche.

## Repartir d'un projet propre

Arrêter le serveur et supprimer le dossier `.workspaces/`. Tout le travail des agents est
perdu ; au lancement suivant, le projet de démo est recréé.

## Signaler un problème

Noter l'étape, ce qui était attendu et ce qui s'est passé, avec une capture d'écran et les
dernières lignes du terminal de `pnpm demarrer`. Les solutions aux soucis courants sont dans
[`runbook.md`](runbook.md).
