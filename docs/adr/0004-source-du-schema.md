# 0004. Schéma tiré des imports et d'`architecture.json`

- Statut : acceptée
- Date : 2026-10-08 (phase 5)
- Complétée par : ADR 0047 (explorateur de fichiers, proposée)

## Contexte

Point ouvert du plan : dériver le schéma des imports, d'une analyse de l'AST, ou d'une
déclaration de l'agent. Il faut aussi montrer ce qui n'existe pas encore (« à faire »).

## Décision

- Les nœuds existants sont les fichiers de `src/`, les arêtes leurs imports relatifs.
- L'agent peut déclarer l'architecture prévue dans `architecture.json` à la racine de son
  worktree (`file`, `label`, `description`, `parent`). Les fichiers déclarés mais absents sont
  « à faire ».
- Le lien entre le schéma et le rendu passe par un attribut `data-mide-src="fichier:ligne"`
  ajouté aux éléments JSX par l'aperçu live, et par `postMessage` entre l'IDE et l'iframe.

## Conséquences

- Le schéma fonctionne sans aucune aide de l'agent, et devient plus riche s'il déclare son plan.
- Pas d'analyse AST complète : un import dynamique ou un alias de chemin n'apparaît pas.
- Seul le code front React est relié au rendu.
