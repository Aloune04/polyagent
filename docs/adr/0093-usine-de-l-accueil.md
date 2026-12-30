# 0093. Une usine à projets sur l'écran d'accueil, et le thème sombre par défaut

- Statut : acceptée
- Date : 2026-12-24
- Complète les ADR 0054 et 0060.

## Contexte

L'écran d'accueil était une page presque vide, blanche sur un appareil réglé en clair. Rien n'y
disait ce que fait Polyagent : partir d'une idée et en sortir un projet.

## Décision

- En bas de l'écran d'accueil, le logo devient une usine faite de grains : ses quatre carrés sont les
  fenêtres. Le sable (les idées) s'envole vers l'entonnoir, des projets sortent sur un tapis, puis
  retombent en sable coloré. Le pointeur creuse le sable et écarte les grains, qui reviennent.
- Tout est dessiné dans un `canvas` par `lib/usine.ts` : ni image, ni bibliothèque, ni appel au
  serveur, aucun jeton. L'animation n'existe que sur l'écran d'accueil et s'arrête quand on le quitte.
- Elle suit le contenu de la page au lieu de le recouvrir, ne prend aucun clic et est ignorée des
  lecteurs d'écran. Si l'appareil demande moins d'animations, rien ne bouge seul : seul le pointeur
  déplace les grains.
- Le thème par défaut devient « Sombre ». « Système » reste au choix dans Réglages > Apparence.

## Conséquences

Un navigateur sans choix enregistré passe en sombre, même si l'appareil est en clair. Un choix déjà
fait est gardé.
