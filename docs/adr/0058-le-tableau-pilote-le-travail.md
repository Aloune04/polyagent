# 0058. Le tableau pilote le travail : carte par carte, sprint par sprint

- Statut : acceptée, faite (2026-11-20), modifiée par l'ADR 0072 (le tableau est une option)
- Date : 2026-11-20
- Complète : ADR 0050 (tableau agile), ADR 0057 (découpage des ADR et premier sprint)

## Contexte

Sur un vrai projet, les équipes codent mais le tableau reste vide : le chef de projet part d'un
objectif, propose un plan, crée les chefs d'équipe, et le travail n'apparaît jamais comme des
cartes ni comme un sprint. La personne veut une vraie gestion de projet : les ADR découpées en
cartes, un sprint, un kanban qui montre où en est chaque carte, et le directeur qui suit les
sprints de tous les projets avec les chefs de projet.

Le mécanisme existe en partie : une carte « démarrée » par la personne passe au chef de projet,
dont le plan peut porter la carte ; ses agents y sont alors rattachés et la font avancer. Mais
rien n'oblige à passer par là, et le chef ne regarde pas le tableau de lui-même.

## Décision

### 1. Le chef de projet commence par le tableau

Sa méthode change :

- **Pas de carte à faire** : il lit les ADR (`lire_adr`) et propose leur découpage en cartes et un
  premier sprint (`proposer_decoupage`, ADR 0057). Il ne crée aucun agent avant que la personne
  ait créé les cartes.
- **Un sprint en cours** : il prend la carte « À faire » la plus prioritaire avec
  `demarrer_carte`, qui la met dans « À faire » et lui donne son contenu et ses critères. Elle
  devient l'objectif de son plan, publié avec sa carte (`publier_plan`, `carte`).
- Un objectif donné par la personne ou le directeur devient d'abord une ou plusieurs cartes.

### 2. Chaque agent travaille sur une carte

- `creer_agent` prend `carte`. Sans elle, l'agent prend la carte du plan de son étape, sinon la
  carte non terminée de son chef.
- Sur un projet qui a des cartes non terminées, un membre d'équipe créé par un chef sans carte
  est **refusé** (409, avec les cartes à faire). Les chefs (de projet, d'équipe) en sont
  dispensés : un chef d'équipe sert plusieurs cartes à la suite. La personne crée ce qu'elle veut
  depuis la page. Un projet sans carte ne change pas.
- La carte avance seule (ADR 0050) : En cours dès qu'un de ses agents travaille, En revue quand
  sa branche est prête, Terminé après fusion, build vert et critères cochés.

### 3. Le directeur suit les sprints (partie 2)

- L'outil `projets` montre pour chaque projet son sprint : « Sprint : 3/8 cartes, fin le 4/12,
  1 bloquée ».
- Un outil `sprint` donne le détail d'un projet : cartes par colonne, agents, cartes bloquées
  (agent en erreur ou en attente), temps restant face aux durées mesurées.

### 4. La fin de sprint (partie 2)

À la date de fin, ou quand toutes ses cartes sont terminées, Polyagent le dit au directeur. Le
directeur et le chef de projet font la revue (fait, pas fait, pourquoi) et proposent le sprint
suivant (`proposer_decoupage`). La personne valide ; le sprint fini est clos.

**Fait (parties 3 et 4 de la décision, PR 2)** : `projets` donne la ligne du sprint de chaque
projet ; l'outil `sprint` le détail (jours restants, cartes par colonne, agents, critères,
retours, cartes bloquées : question en attente, build rouge, conflit, IA arrêtée) ; `clore_sprint`
le clôt. Chaque minute, un projet dont le sprint a toutes ses cartes terminées, ou a passé sa date
de fin, le dit au directeur, une fois (`reviewAskedAt`) ; sans directeur, il le redit plus tard.

### 5. Les colonnes du travail : tests, relecture, validation (partie 3)

Les cinq colonnes (Backlog, À faire, En cours, En revue, Terminé) cachaient le travail de
l'équipe dev, dont les rôles s'enchaînent (architecte, développeurs, testeur, relecteur,
sécurité). Le tableau en a sept :

| Colonne   | Ce qui y est                           | La carte y arrive                                     |
| --------- | -------------------------------------- | ----------------------------------------------------- |
| Backlog   | idées, cartes hors sprint              | création                                              |
| À faire   | cartes du sprint pas commencées        | sprint, `demarrer_carte`                              |
| En cours  | conception et code                     | un de ses agents travaille                            |
| Tests     | le testeur vérifie                     | un testeur est au travail sur la carte                |
| Relecture | relecture du code, sécurité, juridique | un relecteur, la sécurité ou le juridique y travaille |
| À valider | la personne : aperçu, critères, fusion | toutes ses branches sont prêtes                       |
| Terminé   | fusionnée, build vert, critères cochés | la personne                                           |

- La carte va à l'étape la plus avancée de ses agents au travail (les chefs ne comptent pas).
  La personne la déplace à la main comme avant.
- Un build rouge sur un de ses agents, une fois la carte en Tests, Relecture ou À valider, la
  renvoie En cours ; le retour est compté sur la carte (« ↩ 2 »).
- Les cartes « En revue » d'un tableau existant deviennent « À valider » au chargement ;
  l'API accepte encore `review` pour `validation`.
- Jira : En cours, Tests, Relecture et À valider sont « en cours » dans Jira.
- **Fait (partie 3, 2026-11-20).**

## Conséquences

- Le kanban montre le vrai travail : chaque agent est sur une carte, chaque carte avance seule.
- Le chef de projet attend la personne une fois de plus au début (les cartes), puis n'attend plus
  qu'à chaque plan de carte.
- Les projets qui n'ont pas de cartes ne changent pas ; ceux qui en ont doivent rattacher leurs
  agents.
- Tests : règle de rattachement (refus, carte donnée, carte héritée du chef, chefs dispensés, la
  personne libre), `demarrer_carte` par le serveur MCP du chef.

## Découpage

1. PR 1 : méthode du chef, `demarrer_carte`, `carte` dans `creer_agent` et la règle (1, 2).
   ~1 h 30.
2. PR 2 : sprint dans `projets`, outil `sprint` du directeur, fin de sprint et revue (3, 4).
   ~1 h 30.
