# 0065. Une idée tranchée : le directeur prépare le projet, puis lance le chef de projet

- Statut : acceptée, faite (2026-12-06)
- Date : 2026-12-06
- Modifie : ADR 0059 (de l'idée au projet), ADR 0062 (le lancement crée le directeur)

## Contexte

Quand la personne lançait une idée (ou en faisait un POC), Polyagent créait le dépôt et son chef
de projet tout de suite. Le chef partait aussitôt sur les ADR et le découpage, alors que le projet
Jira et les équipes n'étaient pas encore choisis : il travaillait dans le vide, ses cartes étaient
à reprendre, et ses jetons partaient pendant qu'il attendait. Le directeur, lui, n'était que
prévenu, et pas du tout pour un POC.

La personne veut l'ordre d'une vraie équipe : la décision donne un rapport au directeur ; le
directeur crée le projet Jira (avec son accord), le kanban et les équipes ; puis il sollicite le
chef de projet pour lancer la mise en place.

## Décision

- **La décision (POC ou lancement) crée le dépôt et l'ouvre en arrière-plan, sans chef de
  projet.** La personne reste dans l'onglet Direction : le tableau des idées se ferme sur le
  directeur, qui la prend en main. La tâche du
  chef est gardée dans le dossier d'état du projet (`state/lancement.json`), hors du dépôt.
- **Un rapport part au directeur**, créé s'il n'y en a pas, POC compris : l'idée, la décision, le
  projet, et où lire l'étude (`docs/idee.md`, `lire_idee`).
- **Le directeur prépare le projet avec la personne**, une question à la fois :
  1. le projet Jira : en créer un avec `jira_creer_projet` (Scrum ou Kanban), qui attend toujours
     son « oui » dans « Jira à valider » (ADR 0057), ou suivre un projet existant
     (`preparer_projet`). Pour un POC, Jira est facultatif ;
  2. les équipes (`preparer_projet`), à partir de celles que l'étude propose. Un POC garde l'équipe
     dev seule.
- **Puis le directeur lance le chef de projet** avec son nouvel outil `lancer_chef` : le chef part
  avec la tâche gardée au lancement et la consigne du directeur (choix de la personne, priorité).
  Il fait les premières ADR, le découpage en cartes et le premier sprint (`proposer_decoupage`).
- `lancer_chef` est refusé pour un projet qui a déjà un chef de projet, et pour l'onglet Direction.
  Sans tâche gardée (projet non né d'une idée), le chef reçoit une tâche par défaut.
- API : `POST /api/direction/lancer-chef` `{ projet, consigne? }`.
- **L'onglet Direction montre le directeur seul**, en haut à gauche. Ses collègues n'y ont leur
  terminal que pendant qu'ils travaillent, attendent la personne ou sont en erreur ; au repos ou
  en veille, la frise du haut les liste toujours. L'ordre des terminaux ne change pas quand un
  agent se met au travail.

## Conséquences

- Aucun jeton n'est dépensé par un chef de projet qui attend Jira ou les équipes.
- Les cartes du premier sprint partent directement vers les bonnes équipes et le bon projet Jira.
- Un lancement demande quelques minutes d'échange avec le directeur avant que le code démarre.
- Si la personne ferme le directeur avant `lancer_chef`, le projet reste sans chef : `lancer_chef`
  reste possible plus tard, la tâche gardée l'attend.
