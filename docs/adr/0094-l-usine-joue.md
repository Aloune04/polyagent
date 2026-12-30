# 0094. L'usine de l'accueil joue de la musique

- Statut : acceptée
- Date : 2026-12-24
- Complète les ADR 0083 et 0093.

## Contexte

Les agents au travail jouent de la musique (ADR-0083), mais rien ne le laisse deviner avant d'avoir
ouvert un projet. L'usine de l'écran d'accueil peut le faire entendre.

## Décision

- Un bouton « note de musique », à côté du choix de la langue, met le son. Il est **toujours coupé à
  l'ouverture** : le choix n'est pas retenu, et aucun son n'est préparé avant le clic.
- Chaque fenêtre est un instrument (piano, harpe, violoncelle, célesta) et joue quand elle s'allume.
  Un projet qui sort fait monter la harpe. Creuser le sable donne de petites notes, graves à gauche,
  aiguës à droite. La cheminée souffle des notes de couleur, son activé ou non.
- Les instruments, l'écho et les accords sont ceux de la musique des agents (`lib/music.ts`).

## Conséquences

Aucun fichier son, aucun appel au serveur, aucun jeton. La musique s'arrête en quittant l'écran
d'accueil ou en changeant d'onglet, avec l'animation.
