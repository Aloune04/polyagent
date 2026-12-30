# 0028. Un guide dans la page Aide

- Statut : acceptée
- Date : 2026-10-10

## Contexte

Polyagent devient riche : onglets de projets, onglet Direction avec directeur, directeur
financier et responsable des compétences, équipes, limites, réglages. L'aide statique ne
répond plus à « pourquoi mon agent est bloqué ? » ou « pourquoi Limite atteinte ? ». La
personne qui pilote veut pouvoir interroger une IA sur le fonctionnement, depuis la page Aide.

## Décision

- Un rôle « Guide Polyagent » (`guide-polyagent`, `outils: guide`, Claude Code, Sonnet) vit
  dans l'onglet Direction. Le bouton « Demander au guide » de la page Aide le crée la première
  fois (`POST /api/guide`, l'onglet Direction s'ouvre en arrière-plan s'il ne l'est pas), puis
  affiche son terminal dans la page Aide. Il passe par l'abonnement Claude Code de la personne :
  aucune clé d'API à ajouter.
- Il ne fait que lire, par le serveur MCP « polyagent » en mode `guide` :
  - la documentation de Polyagent (`sommaire_doc`, `chercher_doc`, `lire_doc`) : les pages
    Markdown de la racine, de `docs/`, de `docs/adr/` et les fiches de rôle. Seules ces pages
    se lisent, jamais un chemin libre, les réglages ou les fichiers des projets ;
  - l'état en direct (`etat`, `point_projet`) : onglets, agents et ce qu'ils attendent,
    terminaux ouverts et leur limite, jetons enregistrés ou non (jamais leur valeur).
- Il n'a aucun outil pour agir (créer, écrire à un agent, fusionner, régler) : il explique où le
  faire dans l'IDE. Ses demandes d'autorisation restent dans son terminal, devant la personne,
  au lieu de remonter au directeur.

## Conséquences

- Les réponses citent la documentation : elle doit rester à jour à chaque évolution (CHANGELOG,
  ADR, runbook), ce qui était déjà la règle.
- Le guide coûte des jetons comme tout agent ; il apparaît dans Réglages > Coûts. Sonnet suffit
  pour de l'aide ; son modèle se change comme les autres.
- Il prend un terminal sur la limite commune.
