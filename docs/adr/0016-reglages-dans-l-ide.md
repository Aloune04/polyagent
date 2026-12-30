# 0016. Projet et jeton GitHub réglés dans l'IDE

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Pour travailler sur son propre dépôt, il fallait relancer le serveur avec `MULTI_IDE_PROJECT`,
et pour pousser en https, avec `MULTI_IDE_GIT_TOKEN`. Un nouveau projet devait être créé à la
main (`git init`, un premier commit, une application web), sinon l'IDE échouait à son ouverture
(`npm install` sans `package.json`, aucun commit pour les worktrees). La personne qui pilote
veut faire tout cela depuis l'interface, y compris depuis son téléphone.

## Décision

- Un écran « Réglages » choisit le projet : ouvrir un dépôt déjà cloné (navigateur de dossiers
  de la machine du serveur), cloner un dépôt GitHub, ou créer un nouveau projet (application
  web de départ, ou dossier vide avec un README). Le serveur change de projet sans redémarrer
  (`ProjectHost`) : les agents du projet quitté s'arrêtent, leurs worktrees et branches restent,
  et ils reviennent quand on le rouvre. Le choix est gardé pour le prochain démarrage ;
  `MULTI_IDE_PROJECT`, s'il est donné, l'emporte au démarrage.
- Les réglages sont dans un fichier local, `.workspaces/reglages.json` (ignoré par git, lisible
  par son propriétaire seulement) : jeton GitHub, projet ouvert, projets récents. Le jeton est
  vérifié auprès de GitHub à l'enregistrement, n'est jamais renvoyé par l'API (seulement ses
  quatre derniers caractères et le compte), et n'est envoyé qu'à `github.com`, en en-tête HTTP
  (clone, push, liste des dépôts), jamais écrit dans la config git ni dans l'adresse.
  `MULTI_IDE_GIT_TOKEN` sert encore quand aucun jeton n'est enregistré.
- Chaque projet garde son état dans `.workspaces/depots/<nom>` ; deux dépôts du même nom ont
  chacun le leur (`<nom>-<empreinte>`).
- Un dépôt sans commit reçoit un premier commit vide (l'index n'est pas touché : ce qui était
  préparé le reste). Un dépôt sans application web (aucun `package.json` avec un script
  `build`) s'ouvre sans installation, sans build (« Sans build ») ni aperçu.
- La création d'un agent répond dès que son worktree existe (`wait: false` depuis
  l'interface) ; la page suit ensuite sa création (`ProjectState.creating`), son premier build
  et le démarrage de son IA (`AgentInfo.starting`) dans une carte qui liste les agents par
  équipe, avec leur fonction.

## Conséquences

- Plus besoin de variables d'environnement pour l'usage courant ; elles restent pour les
  scripts et les tests (`MULTI_IDE_DATA`, `MULTI_IDE_FOLDER`, `MULTI_IDE_GITHUB_API`).
- Le navigateur de dossiers lit l'arborescence de la machine du serveur : acceptable car le
  serveur n'écoute que sur la boucle locale par défaut et donne déjà des terminaux complets.
- Le jeton est en clair dans un fichier du compte de l'utilisateur, comme celui de `gh` ; une
  IA lancée dans un terminal peut le lire si elle le cherche. Le garder hors des variables
  d'environnement évite au moins qu'il soit hérité par chaque terminal.
- Un clonage long bloque la fenêtre des réglages jusqu'à sa fin (dix minutes au plus).
