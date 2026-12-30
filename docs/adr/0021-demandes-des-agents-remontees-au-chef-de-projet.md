# 0021. Les demandes des agents remontent au chef de projet

- Statut : acceptée
- Date : 2026-10-09
- Complétée par : ADR 0038 (mode auto), ADR 0046 (réponse par défaut et lot, proposée)

## Contexte

Avec plusieurs équipes, chaque agent Claude Code s'arrête sur ses demandes d'autorisation
(« Do you want to proceed? » avant une commande ou une modification de fichier). Il fallait
repérer le point rouge de la frise, ouvrir le terminal de l'agent et répondre là, agent par
agent. Le chef de projet ne voyait ces demandes que s'il pensait à appeler `agents`.

## Décision

- Polyagent tape lui-même dans le terminal du chef de projet chaque demande d'autorisation d'un
  agent, sur une ligne : qui demande, la question, ce qu'elle concerne (les lignes au-dessus du
  menu : outil, commande, fichier) et les choix numérotés. Les questions des agents sans chef
  d'équipe remontent aussi ; celles des membres d'une équipe vont d'abord à leur chef d'équipe.
- Une demande n'est dite qu'une fois (un menu redessiné n'est pas une nouvelle demande), et
  seulement quand l'IA du chef tourne et n'attend pas elle-même sur un menu. Une demande à
  laquelle on a déjà répondu dans le terminal de l'agent n'est plus dite.
- Le chef présente la demande à la personne, attend sa réponse et la transmet telle quelle avec
  `message_agent` : « oui » (choix 1), « non » (Échap) ou le numéro d'un choix. Il n'y répond
  jamais à sa place. Un numéro envoyé à un agent qui n'attend plus est refusé.

## Conséquences

- La personne répond à toutes les demandes depuis le terminal du chef de projet, sans changer
  de terminal ; répondre directement dans le terminal de l'agent reste possible.
- Le texte d'une demande vient du terminal de l'agent : le chef le lit comme une information,
  et ses consignes lui interdisent de répondre seul.
- Sans chef de projet, rien ne change : les demandes restent dans le terminal de chaque agent.
