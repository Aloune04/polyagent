# 0054. Des thèmes en variables CSS, choisis par appareil

- Statut : acceptée
- Date : 2026-11-17
- Complète : ADR 0001 (React et Vite)

## Contexte

Polyagent n'avait qu'un thème sombre, et une soixantaine de couleurs écrites en dur dans la feuille
de style, pensées pour lui : un texte rose pâle lisible sur fond sombre devient illisible sur fond
clair. La vision ([`vision.md`](../vision.md)) range les thèmes parmi les petites améliorations,
sans système de plugins ni code tiers.

## Décision

- **Des variables CSS seulement.** Les couleurs de la page passent par des variables (`--bg`,
  `--panel`, `--text`, `--surface`, `--err-text`, `--info-text`…) ; un thème est un jeu de
  valeurs sous `:root[data-theme='…']`. Les couleurs en dur des surfaces et des textes sur fond
  teinté sont devenues des variables.
- **Quatre choix** : Système (suit le réglage clair ou sombre de l'appareil, par défaut), Sombre
  (l'ancien), Clair, Coloré (fond clair lilas, accents vifs, un dégradé discret sur la barre du haut,
  les panneaux et les boutons principaux), Contraste élevé.
- **Par appareil** : le choix est retenu par le navigateur (`localStorage`), comme les autres
  préférences de l'interface : le téléphone et le PC peuvent avoir chacun le leur. Il s'applique
  avant le premier affichage, et « Système » suit les changements de l'appareil.
- **Le terminal et l'éditeur suivent** : couleurs ANSI lisibles sur fond clair pour xterm.js ;
  thèmes `vs`, `vs-dark` et `hc-black` de Monaco.
- Réglages > **Apparence**.
- Le fond bleu-vert de l'instance Docker ne s'applique qu'aux thèmes sombres.

## Conséquences

- Une nouvelle couleur de la page passe par une variable, sinon elle ne suivra pas le thème.
- L'aperçu des agents (leur application) garde ses propres couleurs.
- Pas de thèmes importés (Ghostty, Kitty, Warp) ni de plugins : à rouvrir si l'usage le réclame.
