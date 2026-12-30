# 0018. Le plan validé dessiné dans le schéma

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Le chef de projet propose un plan dans son terminal et attend le « oui » de la personne qui
pilote. Ensuite, rien dans l'IDE ne montrait ce plan : le schéma ne dessinait que les fichiers
d'un agent à la fois, et pour savoir où en était chaque étape il fallait lire les terminaux.
La personne veut voir le projet en entier, l'exécution du plan, et pouvoir masquer ou afficher
facilement le schéma et l'aperçu.

## Décision

- Le plan validé devient une donnée de l'IDE. Le chef de projet le publie avec un nouvel outil
  MCP, `publier_plan` (objectif, étapes avec identifiant, titre, équipe, étapes préalables et
  fichiers prévus), dès le « oui » et avant de créer les agents. Le serveur le vérifie, le
  garde dans `plan.json` (dossier d'état du projet, jamais dans le dépôt) et l'envoie à la
  page dans l'état du projet.
- Seul le chef de projet publie, ou un chef d'équipe créé à la main, sans chef de projet. Un
  nouveau plan remplace le précédent.
- Chaque agent est rattaché à une étape : `creer_agent` prend un paramètre `etape`, et un
  agent créé par un chef prend l'étape de ce chef.
- L'état d'une étape se déduit de ses agents, sans rien demander à l'IA : à faire (aucun
  agent), en cours, attend une réponse, erreur (build ou conflit), prête à fusionner (commits
  et build vert), terminée (fusionnée). Le calcul est dans `packages/shared/src/plan.ts`.
- Le schéma a trois vues : « Projet » (la branche principale, les fichiers que chaque agent
  ajoute ou modifie avec son nom, les fichiers annoncés par le plan « à faire »), « Plan »
  (les étapes et leurs dépendances, colorées par équipe, avec leurs agents) et « Agent » (la
  vue d'avant). Un nouveau plan affiche le schéma sur la vue Plan.
- « Schéma » et « Aperçu » sont deux boutons indépendants de la barre du haut. Les choix
  (visibles ou non, vue du schéma) sont gardés dans le navigateur.

## Conséquences

- Le plan reste ce que le chef a publié : s'il change de plan sans le republier, le schéma
  montre l'ancien. Ses consignes lui demandent de republier.
- Une étape sans agent reste « à faire », même si le travail a été fait hors de l'IDE.
- La vue Projet lit la branche principale et la copie de chaque agent à chaque changement :
  sur un très gros dépôt, elle peut prendre une seconde.
