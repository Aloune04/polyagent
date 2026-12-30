# 0063. Dans l'onglet Direction, seul le directeur se réveille

- Statut : acceptée, faite (2026-12-06)
- Date : 2026-12-06
- Modifie : ADR 0060 (écran d'accueil), ADR 0062 (« Nouveau projet »)

## Contexte

En rouvrant l'onglet Direction avec « Agents à relancer : tous », chaque agent de l'onglet
repartait : le directeur, mais aussi le directeur financier, la responsable des compétences, le
guide, le chef de projet des études. Chacun reprenait sa tâche et écrivait dans son terminal :
la personne voit tout « s'affoler », et des jetons partent pour des points que personne n'a
demandés.

La personne veut qu'à l'ouverture, et pour un nouveau projet, seul le directeur se manifeste et
lui demande sur quoi on travaille. Partir de la page Idées reste un choix, jamais une obligation.

## Décision

- **À l'ouverture de l'onglet Direction, seul le directeur repart** (rôle qui mène la
  Direction). Ses collègues restent en veille, quel que soit le choix « Agents à relancer » ;
  « aucun » laisse aussi le directeur en veille.
- Un collègue en veille **se réveille quand on lui écrit** : le directeur, une étude d'idée
  (ADR 0059) ou la personne.
- **Un projet créé par le formulaire « Nouveau projet »** (« Créer le dépôt tout de suite »)
  fait venir le directeur, créé s'il n'y en a pas. Le directeur demande à la personne sur quoi on
  travaille. Il lui propose, si elle le veut, de poser d'abord ses idées sur la page Idées ;
  sinon il prépare le projet avec elle (équipes, Jira). Il ne réveille ses collègues que s'il a
  besoin d'eux.
- API : `POST /api/project/new` accepte `directeur: true`, envoyé par le formulaire. Sans lui
  (appel direct, idée lancée), personne n'est prévenu par cette voie : lancer une idée prévient
  déjà le directeur (ADR 0062).

## Conséquences

- Rouvrir Polyagent ne dépense plus de jetons pour les collègues du directeur : ils attendent
  qu'on ait besoin d'eux.
- Créer un projet coûte le démarrage du directeur, et lui seul.
- Les autres onglets suivent toujours « Agents à relancer » (ADR 0060).
