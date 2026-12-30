# 0031. Les agents au repos laissent leur terminal

- Statut : acceptée
- Date : 2026-10-10
- Modifiée par : ADR 0033 (veille au bout de 2 minutes dans tous les onglets, et non 10), ADR 0041 (une commande en cours garde l'agent éveillé)

## Contexte

Le nombre de terminaux ouverts en même temps est limité (12 par défaut, Réglages > Projet), pour
tous les onglets ensemble. Chaque agent garde un terminal, où tourne son IA. Avec plusieurs
projets ouverts, l'onglet Direction et les équipes de chaque projet, la limite est vite
atteinte : créer un agent ou ouvrir un onglet échouait avec « Limite de 12 terminaux actifs
atteinte », alors que la plupart des agents ne faisaient rien. Relever la limite coûte de la
mémoire (une IA par terminal, environ 300 à 500 Mo pour Claude Code).

## Décision

Un agent au repos peut **se mettre en veille** : son terminal et son IA s'arrêtent, sa branche,
ses fichiers, son historique et sa conversation restent. `AgentInfo.sleep` vaut alors `veille`.

- **À la limite**, quand un agent ou un terminal doit s'ouvrir, l'agent au repos depuis le plus
  longtemps (au moins `freeIdleMs`, 1 minute) se met en veille pour lui laisser sa place, dans
  un onglet en arrière-plan d'abord. Ne s'endorment jamais : un chef de projet, le directeur,
  un agent qui travaille, qui démarre, qui attend une réponse ou qui fusionne.
- **Onglets en arrière-plan** : leurs agents au repos depuis `SLEEP_MS` (10 minutes) se mettent
  en veille d'eux-mêmes. L'onglet devant n'est jamais endormi sans besoin.
- **Réveil** : un message à l'agent (de la personne, d'un chef, du directeur, d'une erreur de
  build) le réveille d'abord ; le bouton « Réveiller » de son panneau aussi. Son terminal se
  rouvre (un autre agent peut s'endormir pour cela), son IA reprend sa conversation
  (`claude --continue`, ADR-0029), puis le message est tapé.
- **File d'attente** : sans agent à endormir, l'agent qui doit démarrer (nouvel agent, chef de
  projet à la relance) attend avec `sleep = attente` et démarre seul dès qu'un terminal se libère
  ou que la limite monte, les chefs en premier, l'onglet devant d'abord. La place libérée pour
  quelqu'un lui revient, pas à la file. Un message à un agent en attente est refusé avec la
  raison et le chemin du réglage.
- À la relance de Polyagent, les agents qui ne tiennent pas sous la limite restent en veille,
  les chefs en file d'attente.
- La barre des agents écrit « En veille » ou « Attend un terminal » ; le panneau montre le
  dernier message de l'agent et le bouton « Réveiller » ; le serveur MCP le dit aux chefs et au
  directeur. Routes : `POST /api/agents/:id/veille` et `/reveil`.

Les options écartées : une simple file d'attente sans veille (les agents inactifs bloquent
quand même les nouveaux), relever la limite par défaut (plus de mémoire, le problème revient
plus loin). La limite reste réglable.

## Conséquences

- Ouvrir un agent ou un onglet ne heurte plus la limite tant qu'un agent dort ou peut dormir ;
  seul un terminal simple (« + Terminal ») peut encore la heurter.
- Un agent réveillé met quelques secondes à recharger sa conversation avant de lire le
  message. Une IA autre que Claude Code n'a pas de conversation à reprendre : elle relit sa
  fiche de rôle et sa tâche.
- La mémoire utilisée suit les agents vraiment actifs, pas le nombre d'agents créés.
