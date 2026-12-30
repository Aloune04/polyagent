# 0082. L’écran d’un terminal est gardé par le serveur, le zoom ne change pas sa taille

- Statut : acceptée
- Date : 2026-12-23

## Contexte

Dans le terminal du directeur (Codex), le texte apparaissait mélangé, décalé et en double.

- Le zoom au survol changeait la taille du terminal à chaque passage de la souris, et l’IA
  redessinait toute sa conversation.
- Une page qui se connecte rejouait les 100 000 derniers caractères bruts, dessinés pour toutes les
  tailles que le terminal avait eues.
- Sous Windows, la console remet elle-même ses lignes en page ; xterm.js le faisait aussi.

Mesuré sur 40 messages après cinq changements de taille : 26 restaient à l’écran, 9 après un
rechargement de la page.

## Décision

- Le zoom au survol grossit les lettres et garde le nombre de colonnes et de lignes.
- Le serveur dessine chaque terminal dans un xterm.js sans écran (`@xterm/headless`), à la taille du
  terminal. Une page qui se connecte reçoit cet état, puis la suite de la sortie.
- Sous Windows, xterm.js ne remet plus les lignes en page (`windowsPty`).
- Le clavier va au terminal où la souris reste, sauf si la personne écrit ailleurs.

## Conséquences

- Mesuré avec le même essai : 40 messages sur 40 à l’écran.
- La console de Windows perd encore parfois une ligne pendant un changement de taille.
- Sous Windows, les anciennes lignes gardent leur largeur quand le terminal change de taille.
- Le plein écran change toujours la taille du terminal.
- 1 000 lignes d’historique par terminal sont gardées en mémoire du serveur.

## Complément du 30 décembre 2026

- L’état envoyé à une page redit aussi le format de souris demandé par le programme (`?1006`), que le
  dessin oubliait : après une ouverture ou un rechargement de la page, la molette n’arrivait plus aux IA en
  plein écran.
- Codex est lancé avec `tui.alternate_screen = "never"`, dans le profil de l’agent (ADR-0068) : sa
  conversation reste dans l’historique du terminal, avec une barre de défilement.
