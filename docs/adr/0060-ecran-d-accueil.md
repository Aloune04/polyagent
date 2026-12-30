# 0060. Un écran d'accueil au lancement, et le choix des agents à relancer

- Statut : acceptée, faite (2026-12-05)
- Date : 2026-12-05
- Modifie : ADR 0020 (reprise des agents au redémarrage), ADR 0027 (rouvrir tous les onglets)
- Modifiée par : ADR 0062 (« Nouveau projet » : idée, Direction ou dépôt)
- Modifiée par : ADR 0063 (seul le directeur se réveille)

## Contexte

Au lancement, Polyagent rouvrait le dernier projet et les autres onglets (ADR 0027), et chaque
agent reprenait sa conversation (ADR 0020). Deux incidents l'ont montré :

- le 11 novembre 2026, un essai de `pnpm demarrer --sans-chef --sans-directeur` a rouvert
  un vrai projet et relancé 6 vrais agents et les 3 de l'onglet Direction : des jetons dépensés
  sans le vouloir. `--sans-chef` n'empêche pas la reprise des agents existants ;
- le 27 novembre 2026, à la réouverture d'un vrai projet, 11 agents ont repris d'un coup et lancé
  leurs tests en même temps : le PC a planté (la limite de 2 séries de tests à la fois est venue
  ensuite).

Pour une démonstration, ouvrir Polyagent relance aussi les vrais agents devant le public. La
personne veut choisir ce qui s'ouvre, et ce qui repart.

## Décision

- **Sans projet donné au lancement, Polyagent démarre vide**, sur un écran d'accueil. Rien ne
  tourne : aucun terminal, aucun build, aucune IA.
- L'écran d'accueil propose :
  - **Reprendre la dernière session** : le dernier projet devant, les autres onglets à côté,
    l'onglet Direction compris (ADR 0027 s'applique alors) ;
  - les **projets récents**, un clic pour en ouvrir un ;
  - **Nouveau projet** et **Ouvrir un projet** : la fenêtre « Ouvrir un autre projet » des
    réglages, sur ce choix (cloner depuis GitHub y reste à un clic, comme le projet de démo).
- **Le choix des agents à relancer**, sur le même écran, vaut pour tout ce qui s'ouvre :
  - **Seulement les chefs** (par défaut) : chefs de projet, chefs d'équipe, directeur. Les autres
    agents restent en veille (ADR 0031) : branche, fichiers et conversation gardés. Un message
    d'un chef ou de la personne les réveille, et ils reprennent leur conversation ;
  - **Tous** : le comportement d'avant (ADR 0020) ;
  - **Aucun** : tous en veille.
- Un agent laissé en veille n'ouvre pas de terminal et ne lance pas de build ; son historique
  garde « Laissé en veille à l'ouverture ».
- **Un projet donné au lancement** (`pnpm demarrer --projet X`, `MULTI_IDE_PROJECT`) s'ouvre
  directement, comme avant, avec tous ses agents et les onglets de la dernière fois. `demarrer`
  ne crée le chef de projet et le directeur que dans ce cas : sans `--projet`, il ouvre la page
  sur l'accueil.
- **`POLYAGENT_ACCUEIL=non`** garde l'ancien lancement (dernier projet et onglets rouverts tout
  de suite). Les tests de bout en bout l'utilisent : ils partent du projet de démo.
- API : `GET /api/accueil` (session, onglet Direction, projets récents, un projet est-il
  ouvert), `POST /api/accueil/reprendre` (`{ projets?, relance: 'tous' | 'chefs' | 'aucun' }` ;
  sans `projets`, la dernière session ; `''` est le projet de démo). Sans projet ouvert, le flux
  d'événements envoie la liste des projets, vide, puis l'état du premier projet ouvert.

## Conséquences

- Ouvrir Polyagent ne dépense plus de jetons et ne charge plus le PC avant un choix. Une
  démonstration démarre propre.
- Un clic de plus chaque matin : « Reprendre la dernière session » reste le premier bouton.
- Avec « Seulement les chefs », un membre en veille ne reprend que quand un chef lui écrit. Un
  agent qui était au milieu d'un travail attend donc son chef, ou un clic sur « Réveiller ».
- Ouvrir un projet depuis la fenêtre des réglages relance tous ses agents : le choix de l'accueil
  ne vaut que pour ses propres boutons.
