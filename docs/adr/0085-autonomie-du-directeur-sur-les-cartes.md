# 0085. Autonomie du directeur sur les cartes en place

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0021 et 0024 (demandes remontées), 0025 (ce qui reste à la personne), 0038 (mode
  auto), 0050 (tableau)

## Contexte

Le directeur transmet chaque demande à la personne et n'y répond jamais à sa place. Quand elle
s'absente, le projet s'arrête à la première question. Le lui dire dans son terminal (« gère en
autonomie ») contredit sa fiche et les messages de Polyagent : le résultat serait irrégulier, sans
trace ni limite.

## Décision

Un mode « Autonomie », par projet, activé par la personne, **éteint par défaut et après chaque
redémarrage**. Le tableau sert de contrat : le directeur fait réaliser les cartes en place jusqu'à
« À valider ». Il faut un directeur, une carte à faire et un budget du jour non atteint.

- **Outil `decider_seul`** : le directeur répond à un agent ou au chef de projet, avec sa raison. Le
  serveur vérifie que l'appel vient de lui, que l'autonomie est active et que le sujet n'est pas
  réservé. `repondre_agent` garde son sens : la réponse de la personne.
- **Réservé à la personne**, refusé par le serveur (`packages/server/src/autonomy.ts`) : fusion,
  push, suppression, mise en ligne, dépense, clés, données personnelles, droit et règles métier,
  carte en plus, confiance donnée à un dossier. Une autorisation de commande n'est accordée que si
  le mode auto l'accepterait (ADR 0038), et jamais avec « ne plus demander ».
- **Cartes figées** : les agents ne peuvent ni ajouter une carte, ni changer son titre, sa
  description ou ses critères. Une carte manquante se propose en brouillon (`proposer_decoupage`).
- **Journal** : chaque décision (demande, réponse, raison) est gardée sur disque (100 dernières),
  montrée par le bouton « Autonomie » et dans la frise de l'agent.
- **Arrêt** : bouton « Reprendre la main », cartes toutes faites ou à valider, budget de jetons du
  jour atteint, ou même question tranchée trois fois pour le même agent. Le directeur résume alors.

## Conséquences

- Tant que la personne garde les fusions, une carte qui dépend d'une autre non fusionnée l'attend.
- La liste des sujets réservés lit des mots : elle est large, et certaines questions anodines
  (« supprimer ce bouton ? ») remontent à la personne. Un sujet dit autrement peut lui échapper :
  décider ne donne pour autant aucun outil de fusion ni de push au directeur.
- Le serveur ne peut pas savoir si une réponse passée par `repondre_agent` ou `message_chef` vient
  bien de la personne : là, c'est la fiche du directeur qui l'interdit.
- Suite : un second niveau où le directeur crée ses propres cartes, chacune liée à un critère de fin
  (ADR 0089).
