# 0026. Le directeur financier des jetons et les contextes vidés entre deux tâches

- Statut : acceptée
- Date : 2026-10-09
- Complétée par : ADR 0040 (modèle par difficulté), ADR 0045 (mesure du temps, proposée)

## Contexte

Personne ne suivait les jetons dépensés par les agents. Mesuré sur une longue session de
Claude Code (celle qui construit Polyagent, 3 800 réponses) : 884 millions de jetons relus
depuis le cache pour 3,5 millions écrits, avec un contexte médian de 235 000 jetons. Relu depuis
le cache, un jeton coûte 10 % du prix d'entrée, mais ces relectures pèsent environ 70 % du coût
total. Ce sont les agents qui travaillent longtemps (chefs, directeur) dont le contexte gonfle.
La personne qui pilote veut un responsable de la dépense dans l'onglet Direction, pouvoir
changer les modèles en lot, et repartir d'un contexte propre entre deux tâches.

## Décision

- Les jetons de chaque agent sont lus dans les conversations que Claude Code garde pour son
  worktree (`~/.claude/projects/<dossier>/*.jsonl`) : chaque réponse une fois, par jour local.
  Ils sont pondérés comme ils sont facturés, en équivalent jetons d'entrée : relecture du cache
  0,1, écriture dans le cache 1,25, jeton écrit 5. Le contexte d'un agent est ce que son IA a
  lu à sa dernière réponse. Les autres IA (Codex, Gemini, Aider) sont « non mesurées ».
- Un budget du jour, en millions de jetons pondérés, pour tous les projets (`couts.json`) :
  à 80 % puis à 100 %, une fois par niveau et par jour, le directeur financier est prévenu
  dans son terminal (sinon le directeur), avec les plus gros consommateurs.
- Changer de modèle en lot : par projet, équipe, rôle ou agents nommés. Le modèle est écrit dans
  la commande de lancement de chaque IA et pris à son prochain démarrage. Le changement d'un seul
  agent au repos relance Claude Code sur sa conversation (`--continue --model`), jamais par
  `/model` : cette commande enregistre le modèle comme défaut de tous les futurs Claude Code.
- Vider le contexte d'un agent (`POST /api/agents/<id>/reset`) : il écrit sa passation dans
  `.polyagent/passation.md` (jamais commitée), sa session est vidée (`/clear`, `/new` pour
  Codex), puis sa fiche lui est redonnée avec la tâche suivante (ou la même) et sa passation.
  Pas quand une demande attend une réponse. Un chef le fait pour ses agents (`nouvelle_tache`)
  et pour lui-même après chaque étape du plan (`vider_mon_contexte`, passation déjà écrite).
- Le directeur financier (rôle `directeur-financier`, `outils: couts`, Claude Code, Sonnet)
  vit dans l'onglet Direction. Ses outils MCP : `projets`, `consommation`, `changer_modeles`,
  `vider_contexte`, `message_chef`, `rendre_compte`. Il propose, la personne dit oui, puis il
  agit. La page Réglages > Coûts montre la même chose et fait les mêmes actions.
- Le directeur financier et le responsable des compétences dépendent du directeur : ils lui
  rendent compte (`rendre_compte`), et leurs demandes d'autorisation lui remontent comme celles
  des agents des projets.

## Conséquences

- Gain estimé, pas encore mesuré sur Polyagent : vider le contexte entre deux tâches divise
  à peu près par deux les jetons relus d'un agent qui travaille toute la journée, soit 35 à
  40 % de coût en moins pour lui, avec des réponses plus rapides. Le directeur financier
  pourra le vérifier avec `consommation`, avant et après.
- Ce qu'un agent avait compris et n'a pas écrit dans sa passation est perdu : la qualité de la
  passation compte, et on ne vide jamais un contexte au milieu d'un travail.
- Les prix en euros ne sont pas suivis : ils changent selon les modèles et l'abonnement ; les
  jetons pondérés suffisent pour comparer et pour le budget.
