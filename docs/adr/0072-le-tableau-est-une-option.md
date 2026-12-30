# 0072. Le tableau est une option : le chef de projet demande

- Statut : acceptée
- Date : 2026-12-22
- Modifie : ADR 0058 (le tableau pilote le travail)

## Contexte

L'ADR 0058 fait commencer le chef de projet par le tableau : pas de carte, pas d'agent. Sur
un vrai projet, la personne pilote par objectifs donnés au directeur, sans Jira ni sprint, et
ne veut pas que le tableau devienne obligatoire. Depuis que les agents relancés suivent la fiche
actuelle de leur rôle, son chef de projet aurait suivi l'ADR 0058 à sa prochaine relance.

## Décision

- Le tableau reste disponible, mais c'est la personne qui décide de s'en servir pour un projet.
- Sans décision connue et avec un tableau vide, le chef de projet demande une fois : « Veux-tu
  piloter ce projet avec le tableau (cartes et sprints) ? (o/n) ».
- Il note la réponse dans la mémoire du projet (`projet.md`, outil `noter`, type `projet`),
  lue par toute IA au début de sa tâche : un chef relancé ou vidé ne redemande pas.
- Un tableau qui a déjà des cartes vaut oui.
- Avec non, le chef de projet travaille comme avant l'ADR 0058 : l'objectif donné, sinon les
  prochaines étapes trouvées dans la documentation, plan validé, puis chefs d'équipe.

## Conséquences

- Rien ne change pour un projet qui utilise déjà le tableau.
- La décision vit dans la mémoire du projet, en Markdown : la personne peut la changer en y
  ajoutant une note « pilotage par le tableau : oui » ou « : non ».
- Pas de réglage dans la page pour l'instant : à ajouter si la question revient trop souvent.
