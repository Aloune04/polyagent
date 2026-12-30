# 0014. Rôles en fichiers Markdown, chef de projet outillé par un serveur MCP

- Statut : acceptée
- Date : 2026-10-08

## Contexte

On veut monter une vraie équipe d'agents (architecte, développeurs, testeur, relecteur,
sécurité), puis plusieurs équipes par projet, et un agent qui appelle ces équipes : le chef de
projet. Chaque rôle a ses consignes, son IA et son modèle. Le chef de projet doit pouvoir créer
des agents, suivre leur état et leur écrire, sans pouvoir fusionner ni pousser.

## Décision

- Un rôle est un fichier Markdown : un court en-tête (`nom`, `equipe`, `ia`, `modele`,
  `description`, `outils`) puis les consignes. Une équipe est un fichier JSON qui liste ses
  rôles dans l'ordre du travail. Polyagent fournit l'équipe dev et le chef de projet
  (`packages/server/equipes/`) ; un projet peut les remplacer ou en ajouter dans son propre
  dossier `.polyagent/roles/` et `.polyagent/equipes/`, versionné avec son code.
- Un agent créé avec un rôle reçoit ses consignes, sa tâche et les règles de Polyagent dans
  `.polyagent/agent.md` de son worktree, exclu de git par `info/exclude`. Dès que son IA est
  prête (terminal calme après le démarrage, sans question en cours), l'IDE tape une ligne qui
  lui dit de lire ce fichier puis de faire sa tâche. Le même mécanisme que l'envoi des erreurs
  de build sert pour tout message à un agent (`POST /api/agents/:id/message`), y compris par la
  voix : « Dis au chef de projet : … », « Réponds oui à l'agent 2 ».
- Le chef de projet est un agent comme les autres, avec Claude Code et le rôle
  `chef-de-projet` (`outils: polyagent`). Claude Code est lancé avec `--mcp-config` vers un
  petit serveur MCP de Polyagent (`packages/server/mcp/polyagent-mcp.mjs`) qui appelle l'API
  locale de l'IDE. Quatre outils : `equipes`, `agents`, `creer_agent`, `message_agent`. Aucun
  outil ne commite, ne fusionne, ne pousse ni ne supprime.
- Le chef de projet propose son plan et attend un « oui » avant de créer des agents : sa
  question finit par « (o/n) », donc son point passe au rouge dans la frise (ADR 0013).

## Conséquences

- Les rôles se lisent et se modifient comme de la documentation ; l'équipe d'un projet voyage
  avec son dépôt.
- Le chef de projet n'a besoin d'aucune nouvelle interface : son terminal, la frise et la voix
  suffisent. Les permissions de Claude Code restent actives pour tout le reste (fichiers,
  commandes) ; seuls les outils `polyagent` sont autorisés d'avance.
- Les outils du chef de projet ne marchent qu'avec Claude Code pour l'instant (`--mcp-config`).
  Les autres rôles marchent avec toute IA qui lit un fichier quand on le lui demande.
- La limite de terminaux (8 par défaut) borne aussi le nombre d'agents qu'il peut créer.
- La garde reste humaine : la fusion se fait dans l'IDE, après le build vert.
