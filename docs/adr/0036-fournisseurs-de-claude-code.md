# 0036. D'autres fournisseurs que Anthropic derrière Claude Code

- Statut : acceptée
- Date : 2026-10-21

## Contexte

La personne cherche à faire coder les agents pour moins cher que Claude. Plusieurs fournisseurs
offrent une API compatible avec celle d'Anthropic : DeepSeek (V4 Flash à 0,14 $ / 0,28 $ par
million de jetons, contre 5 $ / 25 $ pour Opus), Kimi (Moonshot), GLM (Z.ai), et Ollama pour
des modèles gratuits sur le PC. Claude Code leur parle si on change ses variables
d'environnement (`ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`). Les agents gardent alors tout
ce que Polyagent sait faire avec Claude Code : outils MCP, hooks, autorisations remontées,
reprise de conversation, vidage du contexte, suivi des jetons. Lancer une autre IA (Aider,
Codex) perdrait une partie de tout cela.

Les agents sont créés par la personne, mais aussi par les chefs : le choix doit pouvoir se
faire par rôle, pas seulement agent par agent.

## Décision

- Une liste fixe de fournisseurs dans le code (`packages/server/src/providers.ts`) : DeepSeek,
  Kimi, GLM et Ollama, chacun avec son adresse et les variables que sa documentation demande.
  Pas d'adresse libre, sauf celle d'Ollama (autre PC, ou l'hôte vu depuis Docker).
- Réglages > Fournisseurs garde, pour chacun, la clé (dans `reglages.json`, lisible par son
  propriétaire seul, jamais renvoyée à la page), un modèle facultatif (obligatoire pour
  Ollama) et les rôles qu'il sert. Un rôle n'a qu'un fournisseur à la fois.
- À la création d'un agent Claude Code : le fournisseur demandé (`provider`, `anthropic` pour
  aucun), sinon celui de son rôle, sinon Anthropic. Un fournisseur sans clé est refusé. Il est
  gardé avec l'agent (`agents.json`) et affiché en badge sur son terminal.
- Le serveur donne les variables au shell du terminal de l'agent, jamais la page :
  `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, et un modèle pour chaque nom (opus, sonnet,
  haiku, sous-agents) quand il est donné. `ANTHROPIC_API_KEY` est retirée, quelle que soit sa
  casse sous Windows : la clé Anthropic du PC n'est jamais envoyée à un autre fournisseur.
- Sans modèle donné, le fournisseur traduit lui-même : chez DeepSeek, `opus` devient V4 Pro,
  `sonnet` et `haiku` V4 Flash. Le changement de modèle en lot (ADR-0026) marche donc aussi.

## Conséquences

- Les rôles moins exigeants (testeur, veille, documentation) peuvent coûter 10 à 50 fois
  moins, sans changer d'outil. Les chefs, le relecteur et la sécurité restent sur Claude.
- DeepSeek, Kimi et GLM ont leurs serveurs en Chine : à éviter pour du code qui touche à des
  données personnelles (RGPD). La page le dit pour chacun.
- Un agent déjà lancé garde ses variables jusqu'à sa mise en veille ou au redémarrage ; une
  clé retirée entre-temps le renvoie vers Anthropic, ce que son historique note.
- Le directeur financier compte ces jetons comme ceux de Claude : il voit la consommation,
  pas le prix réel, qui est bien plus bas.
- Les autres IA (Codex, Gemini, Aider) ne sont pas concernées : elles ont leur propre façon de
  choisir un modèle (`--model`).
