# 0006. Fusion de `main` dans l'agent, puis fast-forward

- Statut : acceptée
- Date : 2026-10-08 (phase 6)
- Complétée par : ADR 0044 (intégration continue verte avant la fusion, proposée)

## Contexte

Plusieurs agents finissent leur travail dans un ordre quelconque. Fusionner directement dans
`main` peut y laisser des conflits ou un code qui ne compile plus.

## Décision

- « Fusionner » fusionne d'abord `main` dans la branche de l'agent, dans son worktree.
- En cas de conflit, la fusion reste en cours et la liste des fichiers est envoyée à l'agent,
  qui résout les marqueurs. Un nouveau « Fusionner » termine.
- `main` n'avance qu'en fast-forward, et seulement si le build de la branche est vert.
- Le push vers le dépôt distant est une action séparée et explicite.

## Conséquences

- `main` compile toujours, et son historique reste linéaire du point de vue de chaque fusion.
- Les conflits sont résolus là où le contexte existe : chez l'agent qui a écrit le code.
- L'ordre de fusion reste un choix de l'utilisateur.
