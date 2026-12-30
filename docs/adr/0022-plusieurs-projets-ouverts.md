# 0022. Plusieurs projets ouverts dans un seul Polyagent

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Un Polyagent n'ouvrait qu'un projet à la fois : en ouvrir un autre arrêtait les agents du
premier. Pour suivre plusieurs projets, il fallait lancer plusieurs Polyagent sur des ports
différents, à environ 1,4 Go de mémoire chacun. La personne veut garder plusieurs projets
ouverts, chacun avec ses agents, et les piloter depuis un directeur (ADR à venir).

## Décision

- Le serveur garde plusieurs projets ouverts à la fois, avec un seul gestionnaire de terminaux
  (la limite de terminaux actifs vaut pour l'ensemble). Chaque projet a un identifiant stable :
  le nom de son dossier d'état (`depots/<nom>`, `demo` pour le projet de démo).
- Une requête vise le projet nommé par l'en-tête `X-Polyagent-Projet` ou le paramètre
  `projet`, sinon celui du cookie `polyagent-projet` (les aperçus, qui ne peuvent pas envoyer
  d'en-tête), sinon le projet actif. Un projet nommé qui n'est plus ouvert donne une erreur :
  un chef ne doit jamais agir sur un autre projet que le sien.
- Les outils MCP des chefs reçoivent l'identifiant de leur projet (`POLYAGENT_PROJET`) et le
  donnent à chaque requête.
- `/ws/events?projet=<id>` ne transmet que les événements de ce projet ; sans paramètre, ceux du
  projet actif, comme avant. Toutes les pages reçoivent la liste des projets ouverts (nombre
  d'agents, agents qui attendent une réponse) dès qu'elle change.
- `POST /api/projects` ouvre un projet à côté des autres, `DELETE /api/projects/<id>` en ferme
  un (ses agents s'arrêtent, leurs worktrees restent) ; le dernier projet ouvert reste.
  `POST /api/project/open` remplace le projet actif, sauf avec `keep` (nouvel onglet).
- La page montre un onglet par projet ouvert, avec un point rouge quand une IA de ce projet
  attend une réponse. Chaque page suit l'onglet choisi : ses requêtes portent l'en-tête, son
  flux d'événements le paramètre, ses aperçus le cookie. Choisir un onglet rend son projet
  actif (`POST /api/projects/<id>/activate`) : c'est lui qui se rouvre au démarrage.
- Les terminaux simples appartiennent à l'onglet où ils ont été ouverts et se ferment avec
  lui ; un onglet ne montre jamais les terminaux des agents d'un autre projet.

## Conséquences

- Un seul serveur pour tous les projets : la mémoire du serveur et de la page est partagée,
  seuls les agents et leurs aperçus s'ajoutent.
- Deux projets peuvent avoir des agents du même nom : tout ce qui vise un agent passe par son
  projet.
- Un projet en arrière-plan continue de tourner, agents et aperçus compris.
