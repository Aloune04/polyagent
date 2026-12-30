# 0080. L’onglet Métier montre les équipes au travail et enregistre leurs décisions

- Statut : acceptée
- Date : 2026-12-23
- Complète l’ADR 0052.

## Contexte

Essai réel : l’onglet Métier restait à zéro. Aucun des huit projets vérifiés n’avait de
`docs/metier/decisions.md`. Les équipes métier devaient l’écrire à la main, dans une forme exacte,
et rien ne le contrôlait. L’onglet affichait aussi des équipes absentes du projet, et pas le travail
de l’équipe présente. Enfin, le compte rendu d’un chef d’équipe fermait la question que le chef de
projet avait posée à la personne : le projet attendait une réponse que rien ne montrait plus.

## Décision

- L’onglet montre d’abord ce qui attend la personne, avec de quoi répondre sur place.
- Il montre ensuite les seules équipes du projet (un agent, une carte ou une décision), ce que fait
  chaque agent et leurs cartes. Les compteurs à zéro ne sont pas affichés.
- Une équipe métier enregistre une décision avec l’outil `enregistrer_decision`. Polyagent prend le
  numéro et écrit le fichier sur la branche de l’agent, toujours « à valider ».
- Une équipe métier qui rend compte sans décision est prévenue, et l’onglet le dit.
- Un message venu d’un agent que l’on dirige ne répond pas à une question posée plus haut.

## Conséquences

- Les avis déjà écrits ailleurs dans un projet n’apparaissent pas seuls.
- Un agent déjà lancé reçoit l’outil à son prochain démarrage.
