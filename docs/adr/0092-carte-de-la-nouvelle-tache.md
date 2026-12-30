# 0092. Une nouvelle tâche dit sa carte

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0050 et 0058 (tableau agile), 0026 (contexte vidé entre deux tâches)

## Contexte

Un agent était rattaché à une carte à sa création seulement. Quand un chef redonnait du travail au même
agent avec `nouvelle_tache`, la carte suivante restait dans « À faire » sans agent, même codée et
fusionnée : vu en tournant la vidéo de démo.

## Décision

- `nouvelle_tache` accepte `carte`. Une fois l'agent relancé, il est rattaché à cette carte.
- Son travail ne compte plus que pour elle : ses anciennes cartes restent où elles sont, et une
  fusion ou un build d'avant ne fait pas avancer la nouvelle.
- Sans `carte`, celle du plan si une étape est donnée. Sinon l'agent garde la sienne ; mais si elle est
  « À valider » ou « Terminé » et qu'il reste des cartes à faire, la demande d'un chef est refusée
  avec la liste de ces cartes.
- La personne, le directeur financier et les tâches données à un chef ne sont pas concernés par ce
  refus.

## Conséquences

- Une retouche sur une carte « À valider » se demande avec l'identifiant de cette carte.
