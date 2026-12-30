# 0081. L’onglet Métier montre les règles actées, le directeur demande le reste

- Statut : acceptée
- Date : 2026-12-23
- Complète l’ADR 0052 et remplace, dans l’ADR 0080, le contenu de l’onglet Métier.

## Contexte

L’onglet Métier mêlait les questions en attente, le travail des équipes et les décisions à valider.
Les questions et les comptes rendus remontent déjà au directeur : l’onglet faisait doublon et
personne ne comprenait son usage.

## Décision

- L’onglet ne montre que les règles métier validées par la personne, par équipe, avec leur source.
- Les décisions à valider vont au directeur, regroupées, une seule fois, quand l’équipe qui les écrit
  est au repos. Sans directeur, elles vont au chef de projet.
- Il les présente à la personne et enregistre sa réponse avec `trancher_decision`. Une équipe ne
  peut pas valider sa propre décision.
- Une branche en retard ne rouvre pas une décision déjà tranchée.
- L’outil `enregistrer_decision` et la correction des questions fermées à tort (ADR 0080) restent.

## Conséquences

- Il faut un directeur ou un chef de projet ouvert pour valider une décision.
- L’accord passe par une IA : sa consigne est de n’enregistrer qu’une réponse explicite.
