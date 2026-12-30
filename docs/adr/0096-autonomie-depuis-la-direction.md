# 0096. L'autonomie se lance aussi depuis l'onglet Direction

- Statut : acceptée
- Date : 2026-12-24
- Complète les ADR 0085 et 0089.

## Contexte

Le bouton « Autonomie » n'était que dans l'onglet d'un projet. La personne le cherche là où se trouve
le directeur : dans l'onglet Direction. Les deux niveaux portaient des noms longs et peu parlants.

## Décision

- L'onglet Direction a son bouton « Autonomie ». Il liste les projets ouverts avec leur état (« En
  autonomie » ou « À la main »), puis montre la même fenêtre que l'onglet du projet choisi.
- L'autonomie reste **par projet** : la Direction n'en a pas une pour tous d'un coup.
- Les deux niveaux s'appellent **« Kanban »** (les cartes en place) et **« Projet complet »** (un but,
  des critères de fin, le directeur crée ses cartes).
- `ProjectSummary` porte `autonomy`, pour montrer l'état de chaque projet sans l'ouvrir.

## Conséquences

Rien ne change dans ce que le directeur peut faire : « Projet complet » ne fusionne, ne pousse, ne
supprime et ne dépense toujours rien sans la personne.
