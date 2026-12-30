# 0047. Un explorateur de fichiers, sans passer par un agent

- Statut : acceptée, faite (arbre, recherche par nom et contenu, Markdown, worktree d’un agent, voix)
- Date : 2026-11-12
- Complète : ADR 0004 (schéma), ADR 0008 (Monaco), ADR 0011 (dépôt existant)

## Contexte

Aujourd'hui, un fichier s'ouvre dans Monaco depuis un nœud du schéma ou depuis le panneau d'un
agent (`FileView`), toujours dans le worktree d'un agent. Le schéma ne montre que les fichiers de
l'application web reliés par leurs imports (ADR 0004). Une classe Java du backend, un ADR, un
`CLAUDE.md` ou une migration SQL n'y figurent pas : pour les lire, la personne demande à un agent
(des jetons et une attente) ou ouvre un autre éditeur.

La personne qui pilote veut voir une classe ou un ADR directement.

## Décision

- Un panneau **Fichiers** montre l'arbre de tout le dépôt, pas seulement de l'application web. Il
  se replie, et s'ouvre par un bouton de la barre du haut ou par Ctrl+P.
- **Ce qu'on regarde se choisit** en haut du panneau : la branche de base (`main`) par défaut, ou
  le worktree d'un agent. Les fichiers qu'un agent a modifiés portent une marque.
- **Recherche** : par nom de fichier (Ctrl+P, comme dans VS Code) et dans le contenu, avec
  `git grep`, donc limitée aux fichiers suivis par git.
- **Lecture** dans Monaco, avec la coloration du langage. Un fichier Markdown (ADR, README) a un
  bouton « Aperçu » qui l'affiche mis en forme ; les liens vers un autre fichier du dépôt
  l'ouvrent dans le panneau.
- **Écriture** : la branche de base est en **lecture seule**, puisqu'aucun agent ni l'éditeur ne
  modifie `main` (ADR 0002). Dans le worktree d'un agent, l'enregistrement reste celui
  d'aujourd'hui (Ctrl+S, puis le build).
- **Ce qui n'est jamais listé ni servi** : `.git`, `node_modules`, les fichiers ignorés par git,
  et les fichiers de secrets (`.env`, `.npmrc`, clés, jetons), avec la même liste que le mode auto
  (ADR 0038). Un chemin qui sort du dépôt, y compris par un lien symbolique, est refusé.
- **Serveur** : deux routes en lecture, l'arbre d'un dossier (chargé dossier par dossier) et le
  contenu d'un fichier, avec le contrôle d'origine de l'ADR 0032 et l'appairage de l'ADR 0034. Un
  fichier de plus de 1 Mo ou binaire n'est pas ouvert : son nom et sa taille suffisent.
- **À la voix** : « ouvre le fichier <nom> » ouvre le premier résultat de la recherche par nom
  (ADR 0009).

## Conséquences

- Lire une classe ou un ADR ne coûte plus ni jetons ni attente.
- Sur le téléphone appairé (ADR 0034), le code du dépôt devient lisible depuis le Wi-Fi : la liste
  des fichiers exclus est la seule barrière, elle a ses tests.
- L'arbre d'un gros dépôt se charge par dossier, pas en une fois.
- Pas de renommage, de création ni de suppression de fichier depuis le panneau : ce travail reste
  aux agents. À revoir si le besoin apparaît.
