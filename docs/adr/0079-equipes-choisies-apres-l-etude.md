# 0079. Choisir les équipes après l’étude

- Statut : acceptée
- Date : 2026-12-23
- Complète l’ADR 0059 et remplace, dans l’ADR 0077, le choix des équipes et de l’IA avant l’étude.

## Contexte

Essai réel : l’assistant demandait les équipes avant l’étude de l’idée, alors que l’étude doit
justement dire quelles équipes il faut. Le choix se faisait donc sur une idée non validée.

## Décision

- Avec une étude, l’assistant demande avant elle l’idée et le suivi seulement. Le récapitulatif dit
  que les équipes seront proposées par l’étude.
- Le chef de projet des études donne ses équipes avec sa partie (`equipes` de `ecrire_etude`). Le
  serveur ne garde que des équipes qui existent (`study.teams`).
- « Lancer le projet », qui valide l’idée, ouvre l’étape des équipes : celles de l’étude sont
  cochées, la personne les ajuste et choisit l’IA, puis vérifie le récapitulatif.
- Sans étude, rien ne change : les équipes sont suggérées d’après la description.

## Conséquences

- Si l’étude ne donne pas d’équipes, la suggestion d’après la description sert de repli.
- Une nouvelle étude remplace les équipes de la précédente.
