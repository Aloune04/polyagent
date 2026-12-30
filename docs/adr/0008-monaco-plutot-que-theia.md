# 0008. Monaco intégré plutôt que migration vers Eclipse Theia

- Statut : acceptée
- Date : 2026-10-08 (phase 7)
- Complétée par : ADR 0047 (explorateur de fichiers, proposée)

## Contexte

Le plan demandait s'il fallait migrer vers Eclipse Theia (éditeur, débogage, extensions VS
Code) en y intégrant le schéma et l'aperçu. L'essai est détaillé dans
[`../evaluation-theia.md`](../evaluation-theia.md) : aucun blocage technique, mais environ
450 Mo de dépendances et un cadre imposé.

## Décision

Rester sur React + Vite et intégrer directement Monaco, l'éditeur de VS Code, chargé seulement
à l'ouverture d'un fichier. L'objectif est un outil léger.

## Conséquences

- Le premier affichage de l'IDE ne grossit pas, et l'interface reste entièrement maîtrisée.
- Pas de débogueur ni d'extensions VS Code. Revenir à Theia si ces besoins deviennent
  prioritaires.
