# 0002. Un agent = un worktree git = une branche = un terminal

- Statut : acceptée
- Date : 2026-10-08 (phase 2)
- Complétée par : ADR 0011 (dépôt existant), ADR 0043 (build rouge qui ne vient pas de l'agent)

## Contexte

Plusieurs IA modifient le même projet en même temps. Si elles partagent un dossier, elles
écrasent les fichiers les unes des autres et aucun build n'est fiable.

## Décision

Chaque agent reçoit un `git worktree` dans `.workspaces/agents/<nom>` sur sa propre branche
`agent/<nom>`, et un terminal ouvert dans ce dossier. La branche `main` du projet de base n'est
jamais modifiée par un agent.

## Conséquences

- Deux agents peuvent modifier le même fichier sans se gêner. Les conflits n'apparaissent qu'à
  la fusion (voir ADR 0006).
- Les worktrees partagent le même dépôt git : créer un agent est rapide et ne copie pas
  l'historique.
- `node_modules` est partagé depuis le projet de base pour ne pas réinstaller par agent.
- Au redémarrage du serveur, les agents sont retrouvés à partir des worktrees existants.
