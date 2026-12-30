# 0084. L’interface en français ou en anglais, au choix

- Statut : acceptée
- Date : 2026-12-23

## Contexte

Polyagent s’ouvre aux contributeurs du monde entier, mais son interface n’existait qu’en français.

## Décision

- La langue se choisit à la première étape de la configuration guidée, sur l’écran d’accueil et dans
  Réglages > Apparence. Chaque navigateur retient la sienne ; sans choix, il suit sa propre langue.
- Le texte français reste dans le code et sert de clé : `t('Fermer')`. Les traductions sont dans
  `packages/client/src/i18n/en/`. Pas de bibliothèque ajoutée.
- Changer de langue recharge la page.
- `scripts/verifier-traductions.mjs`, lancé par `pnpm lint`, refuse un texte français affiché sans
  traduction.

## Conséquences

- Un nouveau texte de l’interface s’écrit avec `t()` et reçoit son anglais dans la même PR.
- Changer un texte français demande de changer sa clé dans le dictionnaire.
- Restent en français : les commandes vocales, les messages du serveur, les consignes et les noms de
  rôle donnés aux agents.
