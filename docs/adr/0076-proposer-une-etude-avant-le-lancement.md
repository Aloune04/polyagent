# 0076. Proposer une étude de l’idée avant de lancer un projet

- Statut : acceptée
- Date : 2026-12-23
- Complète les ADR 0059 et 0074.

## Contexte

Une idée peut être incomplète quand la personne ouvre « Nouveau projet ». L’étude d’une idée existe
(ADR-0059), mais seulement depuis le tableau blanc : l’assistant n’en parlait pas.

## Décision

- Juste après la description, l’assistant demande : « Votre idée est-elle prête ? ». Aucune réponse
  n’est choisie d’avance, car une étude utilise l’abonnement ou le crédit IA.
- « Oui, étudier mon idée d’abord » pose l’idée et sa description sur le tableau blanc, demande son
  étude (avec l’innovation au choix) et ouvre sa fiche. Aucun dépôt n’est créé.
- L’étude lue, « Lancer le projet » sur l’idée rouvre l’assistant. Il ne repose pas la question et
  garde les post-it et l’étude dans `docs/idee.md`.
- « Non, continuer avec mon idée » poursuit la création.
- Sans IA prête, l’assistant dit qu’une étude demande une IA et laisse continuer.

## Conséquences

- Une étude lance au moins quatre agents dans l’onglet Direction. Claude Code peut leur demander de
  faire confiance au dossier : la personne répond dans leur terminal.
- Les choix faits avant l’étude, hors idée et description, sont à refaire au lancement.
