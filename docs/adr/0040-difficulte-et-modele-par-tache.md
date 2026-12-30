# 0040. Une difficulté par tâche, et le modèle qui va avec

- Statut : acceptée
- Date : 2026-11-12 (décision déjà en place, écrite après coup)
- Complète : ADR 0005 (escalade de modèle), ADR 0026 (coûts)

## Contexte

Le modèle d'un agent venait de sa fiche de rôle ou de la demande de création, sans règle : le
chef de projet choisissait sans grille, et un modèle fort servait aussi aux tâches simples.
L'étude `docs/etude-difficulte-et-modele.md` a comparé les façons de faire (routeur, cascade,
découpe par rôle) et retenu la plus simple : sous quelques centaines d'appels par jour, une table
fixe suffit, un classifieur coûterait plus à maintenir qu'il ne fait gagner.

## Décision

- Le chef qui crée un agent (`creer_agent`) donne à la tâche une difficulté de 1 à 4.
- Le modèle vient d'une table des Réglages, une ligne par niveau. Par défaut : `haiku` au niveau
  1, `sonnet` aux niveaux 2 et 3, `opus` au niveau 4 (`DEFAULT_DIFFICULTY_MODELS`). Les noms de
  modèles changent : la table se modifie toujours.
- La même table sert d'échelle à l'escalade d'un agent bloqué sur un build rouge (ADR 0005).
- Chaque agent porte un badge de niveau. Réglages > Coûts donne le tarif par modèle et le coût par
  niveau.
- La durée estimée d'une tâche est la médiane des tâches du même rôle et de la même difficulté,
  donnée au directeur et au chef (`durations.ts`) ; pas d'estimation sous 2 tâches comparables.

## Conséquences

- Le coût suit la difficulté annoncée. Une difficulté sous-estimée se paie en essais ratés, puis
  en escalade : c'est le chef qui porte ce jugement.
- Pas de mesure, pour l'instant, du gain réel par niveau : l'ADR 0045 la donnera.
- L'en-tête de l'étude disait « rien n'est implémenté » : il est corrigé.
