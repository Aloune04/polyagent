# 0061. Un nouveau projet peut reprendre les réglages d'un autre

- Statut : acceptée, faite (2026-12-05)
- Date : 2026-12-05

## Contexte

En créant un nouveau projet, la personne veut garder son « coffre » et son paramétrage de base,
sans le refaire : clés des services, GitHub, équipes, Jira.

Une partie est déjà commune à tous les projets : `reglages.json` et le trousseau du système
(ADR 0055) gardent les clés GitHub, OpenAI, OpenLegi et Jira (site, utilisateur, jeton), les
fournisseurs d'IA, les modèles par difficulté, les tarifs et la limite de terminaux. Un nouveau
projet s'en sert dès son ouverture.

Le reste est propre à chaque projet, dans son dossier d'état (hors du dépôt) : les équipes
choisies (`teams.json`), le lien Jira, c'est-à-dire quel projet et quel tableau Jira
(`jira.json`), et l'intégration continue (`integration.json`). Il repart de zéro à chaque
nouveau projet.

## Décision

- Le formulaire « Nouveau projet » a une case **« Reprendre les réglages de : [projet récent] »**,
  cochée par défaut sur le dernier projet ouvert quand il y en a un.
- Cochée, le serveur copie dans le dossier d'état du nouveau projet, avant de l'ouvrir, les
  fichiers `teams.json`, `jira.json` et `integration.json` du projet choisi (la liste est
  `REGLAGES_REPRIS`, dans `packages/shared`). Un fichier absent n'est pas copié.
- Ne sont **jamais** repris : le dépôt et son historique, le tableau, le plan, les agents, les
  vérifications déclarées et le script de préparation, propres au code du projet.
- Le projet choisi doit être un projet récent (`reglagesDe` dans `POST /api/project/new`) :
  aucun autre dossier du disque n'est lu.
- Les clés ne sont pas copiées : elles sont déjà communes à tous les projets.

## Conséquences

- Un nouveau projet a tout de suite ses équipes et son intégration continue, comme le précédent.
- Reprendre le lien Jira relie le nouveau projet au même tableau Jira que l'autre : décocher la
  case, ou changer le lien dans les réglages du projet, pour un autre tableau.
- Cloner ou ouvrir un dépôt ne propose pas la case : seul « Nouveau projet » l'a.
