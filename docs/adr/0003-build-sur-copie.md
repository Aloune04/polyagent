# 0003. Build sur une copie figée, aperçu des seuls builds réussis

- Statut : acceptée
- Date : 2026-10-08 (phases 3 et 4)
- Complétée par : ADR 0031 (limite de terminaux et veille), ADR 0042 (vérifications par projet, proposée)

## Contexte

Une IA écrit les fichiers un par un. Un build lancé pendant qu'elle écrit peut mélanger
anciennes et nouvelles versions, et un aperçu branché directement sur les sources affiche des
pages cassées la moitié du temps. Le plan exige que l'aperçu n'affiche jamais du code qui ne
compile pas.

## Décision

- Les modifications sont regroupées (600 ms) puis copiées dans un dossier « stage ». Le build
  tourne sur cette copie. Si des fichiers ont changé pendant le build, son résultat est ignoré.
- Un build réussi publie sa sortie dans `/preview/<agent>/` et copie ses sources dans le
  dossier de l'aperçu live, que le serveur Vite de l'agent recharge à chaud.
- Un build en échec ne touche à aucun des deux.

## Conséquences

- L'aperçu live ne montre que du code qui compile, au prix d'un léger délai (le temps du build).
- Chaque résultat de build correspond à un état cohérent des fichiers, ce qui rend l'historique
  rejouable (ADR 0007).
- Un serveur Vite par agent consomme de la mémoire : le nombre de terminaux actifs est limité
  à 8 par défaut.
