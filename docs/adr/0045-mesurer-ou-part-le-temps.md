# 0045. Mesurer où part le temps

- Statut : acceptée, faite (journal, chiffres, Réglages > Temps, outil `temps` du directeur) ;
  les jetons pondérés restent par agent (Réglages > Coûts), pas par tâche
- Date : 2026-11-12
- Complète : ADR 0026 (coûts), ADR 0030 (chefs bloqués)

## Contexte

Polyagent mesure les jetons (ADR 0026) et estime la durée d'une tâche (ADR 0040), mais pas le
temps perdu. Le seul chiffre connu vient d'un relevé fait à la main le 23 octobre : 3 h 20
d'attente d'une réponse de la personne sur 6 h de travail. Autre exemple : sur un vrai projet, une
fonctionnalité a reçu son feu vert de relecture le 11 novembre et n'était toujours pas fusionnée
le lendemain, sans que rien ne le montre.

Sans mesure, on ne sait pas si une amélioration (mode auto, veille, annonces vocales) fait gagner
du temps.

## Décision

- Polyagent écrit, pour chaque agent, ses changements d'état déjà connus, avec l'heure : travaille,
  attend une réponse, au repos, en veille, attend un terminal, build rouge, prête à fusionner,
  fusionnée. Dans le dossier d'état du projet, sans aucun contenu (ni question, ni code).
- Pour chaque tâche : temps de travail, attente de la personne, attente d'un terminal, temps en
  rouge, délai entre « prête à fusionner » et la fusion, jetons pondérés.
- Trois chiffres suivis par jour et par projet :
  1. la part du temps passée à attendre la personne ;
  2. le délai médian entre « prête à fusionner » et la fusion ;
  3. le nombre de tâches fusionnées.
- Une page Réglages > Temps les montre, avec les attentes en cours, la plus ancienne en premier.
  Le directeur les lit par un outil `temps`.
- Chaque amélioration de la performance se juge sur ces chiffres, avant et après. Une
  amélioration sans effet mesuré se retire.

## Conséquences

- Aucun coût en jetons : ce sont des états que Polyagent connaît déjà.
- La précision est celle de la lecture du terminal (ADR 0013) : une question non reconnue compte
  comme du repos, pas comme une attente.
- Le chiffre le plus utile sera sans doute le délai avant fusion : il dépend de la personne, pas
  des agents.
