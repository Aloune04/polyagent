# 0005. Erreurs renvoyées en les tapant dans le terminal de l'agent

- Statut : acceptée
- Date : 2026-10-08 (phase 6)
- Complétée par : ADR 0040 (table des modèles par difficulté), ADR 0043 (build rouge qui ne vient pas de l'agent), ADR 0042 et 0044 (proposées)

## Contexte

La boucle de correction doit renvoyer les erreurs de build à l'agent. Les CLI d'IA (Claude
Code, Codex, Gemini, Aider) n'ont pas d'API commune : leur seule entrée commune est le clavier
du terminal.

## Décision

- Les erreurs sont tapées dans le terminal de l'agent, en une seule ligne préfixée par
  `[Multi-IDE]`, après 2,5 s d'échec (`FEEDBACK_DELAY_MS`).
- Seulement si un programme autre que le shell tourne au premier plan. Dans un shell nu, le
  texte serait exécuté comme une commande.
- Une fois par erreur différente, au plus 3 fois d'affilée sans build réussi. Une case par
  agent coupe le renvoi.

## Mise à jour : escalade de modèle

Une IA bloquée sur un build rouge gagne souvent à changer de modèle plutôt qu'à réessayer.
Quand les essais sont épuisés et que le build reste en échec, l'agent passe d'un cran dans
l'échelle, puis reçoit de nouveau ses essais. L'échelle est la table des modèles par difficulté
des Réglages, du niveau 1 au 4, sans doublon (`escalationLadder` dans `agents.ts`) : `haiku →
sonnet → opus` par défaut, elle suit les modèles que l'utilisateur choisit. Cela vaut aussi pour
une erreur identique, mais seulement après un build lancé depuis le dernier message
(`lastFeedbackRun`) : un événement répété du même build ne prouve pas que l'agent a réessayé. Au
dernier modèle de l'échelle, ou pour un modèle hors de l'échelle, le renvoi s'arrête comme avant.

## Mise à jour : tests rouges

Le build ne lance aucun test : un agent pouvait casser le comportement sans que rien ne le dise.
Après un build réussi, `BuildRunner` lance maintenant `npm test` dans la même copie des sources,
si le projet a un vrai script `test` (pas le message par défaut de npm), 2 minutes au plus. Le
résultat est dans `build.tests`. Des tests en échec ne font pas échouer le build, pour que l'aperçu
suive les fichiers de l'agent. Mais `redReport` les traite comme un build rouge : leurs erreurs
sont renvoyées (« Les tests échouent… »), avec les mêmes essais, la même escalade de modèle et la
même remise à zéro quand tout passe. Pas de réglage de la commande pour l'instant : un projet qui
veut d'autres tests les met derrière son script `npm test`.

## Conséquences

- Fonctionne avec n'importe quelle CLI d'IA, sans intégration spécifique.
- Si l'utilisateur est en train de taper dans le terminal, le message s'insère dans sa saisie.
- La limite de 3 évite qu'une IA bloquée tourne en rond indéfiniment.
