# 0007. Historique stocké en commits sur des refs git privées

- Statut : acceptée
- Date : 2026-10-08 (phase 7)

## Contexte

Le replay doit montrer le schéma, les fichiers et l'aperçu à chaque étape de la construction,
sans polluer les branches de l'utilisateur ni prendre trop de place.

## Décision

- Chaque étape (build, commit, message renvoyé, conflit, fusion) devient un commit sur
  `refs/multi-ide/history/<agent>`, une ref hors des branches. Son arbre est la copie exacte
  des sources construites, écrite avec un index git temporaire.
- La sortie des builds réussis est gardée dans `.workspaces/state/history/<agent>/<n>/dist`
  et servie sur `/replay/<agent>/<n>/`.

## Conséquences

- Git ne stocke qu'une fois les fichiers identiques : l'historique coûte peu.
- `git log` et les branches de l'utilisateur ne voient pas ces commits.
- Les sorties de build gardées grossissent avec le temps : un nettoyage sera utile pour de
  longues sessions.
