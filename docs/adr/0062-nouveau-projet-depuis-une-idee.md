# 0062. « Nouveau projet » part d'une idée, de la Direction ou d'un dépôt

- Statut : acceptée, faite (2026-12-05)
- Date : 2026-12-05
- Modifie : ADR 0059 (de l'idée au projet), ADR 0060 (écran d'accueil)
- Modifiée par : ADR 0063 (seul le directeur se réveille)
- Modifiée par : ADR 0064 (tableau des idées neuf, anciennes idées rangées)
- Modifiée par : ADR 0065 (le directeur prépare le projet, puis lance le chef)

## Contexte

L'écran d'accueil (ADR 0060) proposait « Nouveau projet » : un dépôt créé tout de suite, sans
passer par les idées. Or le chemin prévu par l'ADR 0059 commence plus tôt : poser ses idées sur
le tableau blanc de l'onglet Direction, demander une étude, puis décider de lancer.

La personne veut, en créant un projet, arriver d'abord sur la page Idées, sans qu'aucun agent ne
soit créé ; le directeur vient quand le projet est lancé. Elle veut aussi pouvoir sauter cette
étape et aller directement à l'onglet Direction.

Le tableau blanc marche déjà sans agent. Mais lancer une idée ne créait que le chef de projet :
le directeur, qui prépare le projet avec la personne (équipes, Jira), n'était que prévenu, et
seulement s'il existait.

## Décision

- Sur l'écran d'accueil, **« Nouveau projet »** propose trois départs :
  - **Partir d'une idée** : l'onglet Direction s'ouvre seul, devant, avec le tableau des idées.
    Aucun agent n'est créé ;
  - **Aller à la Direction** : l'onglet Direction seul, devant, tel quel. Le directeur se crée
    avec son bouton ;
  - **Créer le dépôt tout de suite** : le formulaire « Nouveau projet », avec la reprise des
    réglages d'un autre projet (ADR 0061).
- Ouvrir l'onglet Direction depuis l'accueil suit le choix « Agents à relancer » pour les agents
  qu'il a déjà ; il n'en crée aucun. API : `POST /api/accueil/reprendre`
  `{ direction: true, relance }`.
- **Lancer une idée crée le directeur** quand l'onglet Direction n'en a pas, puis le prévient
  comme avant. Un POC ne le crée pas : son chef de projet le mène seul.

## Conséquences

- Aucun jeton n'est dépensé tant que la personne pose ses idées : les premiers agents sont ceux
  de l'étude, si elle la demande, puis le chef de projet et le directeur au lancement.
- Le choix « Créer le dépôt tout de suite » garde le chemin court pour qui sait déjà ce qu'il
  veut faire.
