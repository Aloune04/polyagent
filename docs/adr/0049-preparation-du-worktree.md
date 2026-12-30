# 0049. Préparer le worktree d'un agent avant de lancer son IA

- Statut : acceptée
- Date : 2026-11-14
- Complète : ADR 0002 (un agent, un worktree), ADR 0042 (vérifications déclarées), ADR 0043
  (build rouge hors du périmètre de l'agent)

## Contexte

Un worktree d'agent ne contient que les fichiers suivis par git. Polyagent y relie les
`node_modules` du projet de base par une jonction (`createWorktree`) et installe ces dépendances
une seule fois, à l'ouverture du projet, si elles manquent. Trois cas restent sans réponse :

- **Les fichiers non suivis** : un `.env`, une clé de développement, un fichier de configuration
  local n'existent pas dans le worktree. L'agent construit ou teste sans eux et échoue.
- **Les autres dépendances** : un backend Maven, un environnement Python, un second
  `package.json` (constaté sur un vrai projet le 5 novembre 2026, avec
  `@rive-app/react-canvas`).
- **Les dépendances qui changent** : l'ADR 0043 laisse ouverte la réinstallation quand le fichier
  de verrouillage de la branche de base change. Aujourd'hui, le chef de projet est seulement
  prévenu.

Orca règle le premier cas par un script de préparation par projet (« Workspace hooks »).

## Décision

- **Un script de préparation par projet**, réglé dans Réglages > Projet. Comme les vérifications
  (ADR 0042), il est gardé **dans le dossier d'état de Polyagent, jamais dans le dépôt** : un
  agent qui pourrait le modifier ferait exécuter ce qu'il veut à chaque nouvel agent.
- Il tourne **dans le worktree, après sa création et avant le lancement de l'IA**, avec trois
  variables : `POLYAGENT_BASE` (dossier du projet de base), `POLYAGENT_WORKTREE` et
  `POLYAGENT_AGENT`. Exemple : `cp "$POLYAGENT_BASE/.env" .env`. (`POLYAGENT_PROJET` désigne
  déjà l'identifiant du projet pour le serveur MCP, d'où un autre nom.) Il est écrit pour `sh` :
  Git Bash sous Windows, PowerShell si Git for Windows manque. Il est arrêté au bout de 10 min.
- **L'IA attend la fin du script.** Le panneau de l'agent dit « Préparation du dossier de
  l'agent » pendant qu'il tourne, et l'historique garde « Worktree préparé » ou « Préparation
  échouée ». S'il échoue, l'IA n'est pas lancée : le panneau montre la fin de sa sortie, avec
  deux boutons, « Relancer la préparation » et « Lancer quand même ».
- **Proposé, jamais deviné en silence.** Tant que le projet n'a pas de script, Réglages > Projet
  en propose un d'après ce qu'il trouve (des fichiers `.env*` ignorés par git : les copier ; un
  `pom.xml` : `mvn -B -q dependency:go-offline`). La personne le reprend ou le laisse vide.
- **Sans script**, rien ne change : jonction vers les `node_modules` de base, comme aujourd'hui.
- **Un script de rangement**, facultatif, tourne avant la suppression d'un worktree (2 min au
  plus) ; son échec n'empêche pas la suppression.
- **Dépendances qui changent.** Avant de créer un agent et après chaque fusion dans la branche de
  base, Polyagent compare l'empreinte du `package-lock.json` du dossier du projet à celle de la
  dernière installation (`installation.json`, dossier d'état ; la première empreinte vue est
  prise pour installée). Si elle a changé, il **suspend les renvois d'erreurs de build** de tous
  les agents du projet, réinstalle (`npm ci`), puis relance les builds en échec ou lancés entre
  temps. Les erreurs vues pendant la suspension ne sont pas envoyées et ne comptent pas dans les
  essais. Une seule réinstallation à la fois. Chaque agent garde « Dépendances du projet
  réinstallées » dans son historique ; un échec est dit au chef de projet. Seulement quand la
  branche de base est celle du dossier du projet, là où les dépendances sont installées. Cela
  ferme ce que l'ADR 0043 laissait ouvert.

## Conséquences

- Un agent démarre avec ce que la personne a sur son propre poste, `.env` compris.
- Un nouvel agent met plus de temps à démarrer quand le script est long ; la préparation se voit
  dans son terminal.
- Le script s'exécute avec les droits de la personne, comme `npm run build` déjà. Il vient
  d'elle, pas du dépôt : un dépôt cloné ne peut pas en imposer un.
- Ce qui est copié (`.env`, clés) est lisible par l'IA de l'agent. C'était déjà le cas dans le
  projet de base ; le bac à sable des agents (roadmap) devra en tenir compte.
