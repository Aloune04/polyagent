# 0024. L'onglet Direction et son directeur

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Avec plusieurs projets ouverts (ADR-0022), chaque chef de projet présente dans son propre
terminal les demandes d'autorisation des agents de son projet (ADR-0021). La personne qui pilote
doit passer d'onglet en onglet pour répondre et pour suivre l'avancement. Elle veut un seul
interlocuteur au-dessus des chefs de projet : un directeur, dans un premier onglet, à qui tout
remonte.

## Décision

- L'onglet Direction est un projet ouvert comme les autres, toujours en tête des onglets. Son
  dossier est un petit dépôt créé par Polyagent dans son dossier de données (`direction/`). Il
  n'est jamais le projet qui se rouvre au démarrage, n'a ni schéma ni aperçu, et n'offre que
  ses propres rôles (`outils: direction` dans la fiche), qu'aucun autre projet n'offre.
- Le directeur (rôle `directeur`, Claude Code, Opus) ne crée aucun agent, ne modifie aucun
  fichier, ne fusionne et ne pousse rien. Ses outils MCP : `projets` (l'état de chaque projet
  ouvert), `point_projet` (le détail d'un projet), `message_chef` (écrire au chef de projet d'un
  projet) et `repondre_agent` (transmettre la réponse de la personne à un agent).
- Tant qu'un directeur est prêt (son IA tourne et n'attend pas la personne), Polyagent tape
  dans son terminal les demandes des agents de tous les projets, celles des chefs de projet
  comprises, avec le projet et l'agent à qui répondre. Sinon elles restent chez le chef de
  projet, comme avant, et partent au directeur dès qu'il est libre.
- Les chefs de projet rendent compte au directeur avec l'outil `rendre_compte`. Un compte
  rendu arrivé pendant que le directeur attend la personne lui est donné dès qu'il est libre ;
  sans directeur, l'outil est refusé et le chef s'adresse à la personne dans son terminal.
- Les lignes de plusieurs projets sont tapées l'une après l'autre dans le terminal du
  directeur, jamais mêlées.

## Conséquences

- La personne peut tout suivre et tout autoriser depuis l'onglet Direction ; les autres onglets
  restent disponibles pour regarder un projet de près.
- Le directeur n'agit qu'à travers les chefs de projet et les réponses de la personne : il ne
  peut rien décider à sa place.
- Le responsable des compétences, à côté du directeur, fera l'objet de sa propre décision.
