# 0030. Les chefs de projet bloqués se voient, et le directeur l'apprend

- Statut : acceptée
- Date : 2026-10-10

## Contexte

En essayant l'onglet Direction, la personne qui pilote a remarqué que les chefs de projet
remontaient mal leurs informations au directeur, et qu'elle ne voyait pas facilement quand un
chef de projet était bloqué. Ce que nous avons trouvé :

- les comptes rendus au directeur dépendaient du seul chef de projet, qui devait penser à
  appeler `rendre_compte`. Un chef qui s'arrête sur une question libre (« Quelle option
  préfères-tu ? ») ou qui attend une équipe sans le dire laisse le projet immobile, sans
  signal ;
- deux envois au directeur qui se croisaient (un compte rendu, et le directeur qui redevient
  libre) tapaient le même compte rendu deux fois, puis perdaient le suivant ;
- une ligne de Polyagent (compte rendu, demande, consigne) pouvait se mêler à une autre ligne
  tapée au même moment, ou à ce que la personne était en train d'écrire dans le terminal ;
- l'onglet ne montrait qu'un point rouge quand une IA posait une question détectée.

## Décision

- Un projet est **à l'arrêt** quand son chef de projet s'est arrêté et qu'aucun de ses agents
  ne travaille ni ne démarre depuis 2 minutes. Polyagent le note (`stalledSince` du projet).
  - Si le chef ne t'a pas rendu compte pendant son dernier tour, Polyagent écrit au directeur
    « [Polyagent] <projet> est à l'arrêt : … », avec le dernier message du chef ou le fait que
    son IA n'a pas démarré. Un seul message par arrêt. Rien quand le chef attend une réponse :
    sa question monte déjà avec sa demande.
  - Le chef de projet doit rendre compte chaque fois qu'il s'arrête pour attendre quelqu'un
    (sa fiche de rôle le dit).
- Chaque onglet donne l'état de son chef de projet : travaille, attend une réponse (sa
  question), au repos (son dernier message, lu dans la sortie de Claude Code), IA non
  démarrée. Un chef bloqué ou un projet à l'arrêt s'écrit sur l'onglet (« chef : attend »,
  « chef : IA arrêtée », « à l'arrêt »). Dans l'onglet Direction, une ligne par projet dit ce
  que fait son chef, les bloqués en premier ; un clic mène au chef.
- Les outils du directeur (`projets`, `point_projet`) donnent aussi le dernier message des
  agents au repos, les IA non démarrées et les projets à l'arrêt.
- Les comptes rendus gardés pour le directeur partent un seul tour à la fois. Les lignes tapées
  dans un même terminal passent l'une après l'autre, et jamais pendant que la personne tape
  dans ce terminal : Polyagent attend 3 secondes après sa dernière touche, ou jusqu'à 30
  secondes si elle n'a pas envoyé sa ligne.

## Conséquences

- Un projet qui n'avance plus se voit sur son onglet et dans la Direction, et le directeur le
  sait même quand le chef a oublié de rendre compte.
- Un arrêt normal (le chef attend une équipe qui travaille) n'est pas signalé : il y a des
  agents qui travaillent.
- Un message au directeur pour un arrêt coûte quelques jetons (Opus), une fois par arrêt.
- Le dernier message du chef est lu dans l'affichage de Claude Code : pour une autre IA, il
  manque et le message dit « illisible ».
- Une ligne de Polyagent peut attendre jusqu'à 30 secondes que la personne envoie la sienne.
