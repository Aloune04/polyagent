# 0087. Une IA arrêtée toute seule est signalée, jamais relancée seule

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0021 et 0024 (demandes remontées), 0030 (projet à l'arrêt), 0031 (veille et réveil),
  0053 (notifications), 0068 (plusieurs moteurs)

## Contexte

Le directeur tournait sous Codex. Codex a planté seul (code de sortie -1073741819) et le terminal est
revenu à l'invite du shell. Polyagent l'a affiché « au repos » pendant des heures : il lit l'activité
dans la sortie du terminal, et un shell silencieux ressemble à une IA qui a fini. Personne n'a été
prévenu, et tout ce qui était destiné au directeur attendait.

`AgentInfo.startError` disait déjà qu'une IA n'avait pas démarré, mais seulement au démarrage.

## Décision

- **Détection** : toutes les 30 s, Polyagent regarde si le terminal de chaque IA est revenu au shell
  (ou s'est fermé). Il relit 5 s plus tard : une seule lecture ne compte pas. Une liste de programmes
  illisible n'est pas une preuve d'arrêt. Les programmes lancés par l'IA ne changent rien : seul
  compte ce que le shell fait tourner.
- **Ce qui n'est pas un arrêt** : un agent en veille, en démarrage, en réveil, en changement d'IA ou
  dont le contexte se vide ; un agent factice, sans commande, ou avec une commande qui n'est pas une
  IA et sans rôle. Une IA n'est « arrêtée » que dans un terminal où Polyagent l'a vue tourner.
- **Affichage** : le même champ `startError` sert, donc le panneau, la frise, l'onglet du projet, la
  ligne du chef dans Direction et les outils des chefs disent « IA arrêtée ».
- **Alerte** : une annonce vocale et une notification, une fois par arrêt, et une ligne dans la frise
  de l'agent.
- **Directeur et chefs** : arrêtés, ils ne comptent plus comme prêts. Les comptes rendus restent
  gardés, une question non remise dit pourquoi elle attend, et l'autonomie (ADR 0085) ne s'active
  pas. Comme quand le directeur est occupé, la demande d'un agent passe au chef de projet s'il est
  libre.
- **Bouton « Relancer l'IA »** : le réveil existant, avec un nouveau terminal et la reprise de la
  conversation quand l'outil le permet.
- **Pas de relance automatique** : une IA qui plante en boucle dépenserait des jetons pour rien, sans
  que personne ne le voie. La personne décide.

## Conséquences

- L'arrêt est vu en 40 s environ. Sous Windows, chaque passage coûte une lecture de la liste des
  programmes, partagée par les terminaux.
- Quitter soi-même l'IA (`/exit`) donne la même alerte : Polyagent ne distingue pas les deux cas.
- Une IA relancée à la main dans le même terminal est reconnue, et l'alerte s'efface.
- Un programme lancé à la main dans le terminal d'une IA arrêtée, s'il dure, passe pour elle ;
  l'alerte revient quand il se termine.
- Un membre arrêté peut toujours être mis en veille après son temps de repos : il garde « IA
  arrêtée », et un message le réveille, comme tout agent en veille.
- Une IA figée, dont le programme tourne encore, n'est pas détectée.
