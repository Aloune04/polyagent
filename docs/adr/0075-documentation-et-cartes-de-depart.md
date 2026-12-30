# 0075. Une documentation et des cartes dès la création d’un projet

- Statut : acceptée
- Date : 2026-12-23
- Complète les ADR 0058, 0065, 0072 et 0074.

## Contexte

Premier essai réel de la création guidée : Kanban intégré choisi, chef de projet lancé. Le tableau
est resté vide jusqu’à ce que la personne relance le chef, puis n’a eu qu’une carte pour tout le
projet. Aucune ADR, aucune spécification, aucune feuille de route. L’assistant demandait seulement
au chef « un premier plan ».

## Décision

- Tout projet créé par Polyagent (assistant, création rapide, idée, POC) reçoit dans son premier
  commit une documentation de départ : `docs/spec.md`, `docs/adr/README.md` (règle et modèle),
  `docs/roadmap.md`, `docs/runbook.md`, `docs/tutoriel.md` et `CHANGELOG.md`, liés depuis le README.
  Ce sont des trames courtes, écrites sans IA, donc sans jeton.
- Avec un tableau (Kanban intégré ou Jira), le chef propose dès son premier tour un découpage en
  plusieurs cartes et un premier sprint, en brouillon au-dessus du tableau. La première carte
  complète la documentation. Il n’attend pas de réponse pour proposer ; la personne valide toujours
  les cartes.
- Sans tableau, la première étape du plan complète la documentation.
- Ensuite, une carte qui change un comportement a pour critère la mise à jour de la documentation
  concernée.

## Conséquences

- Un dépôt ouvert ou cloné n’est pas modifié : Polyagent n’y ajoute aucun fichier.
- La première carte coûte des jetons, comme toute carte, et peut être retirée du brouillon.
- `CHANGELOG.md` et la feuille de route peuvent être modifiés par plusieurs branches à la fois : les
  conflits se règlent à la fusion, comme pour les autres fichiers.
