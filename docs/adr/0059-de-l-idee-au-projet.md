# 0059. De l'idée au projet : tableau blanc, étude, décision

- Statut : acceptée, faite (2026-11-21)
- Date : 2026-11-20
- Complète : ADR 0024 (Direction), ADR 0057 (préparer un projet), ADR 0058 (tableau et sprints)
- Modifiée par : ADR 0062 (le lancement crée le directeur)
- Modifiée par : ADR 0064 (tableau des idées neuf, anciennes idées rangées)
- Modifiée par : ADR 0065 (le directeur prépare le projet, puis lance le chef)

## Contexte

La personne veut poser ses idées avant même d'avoir un projet, les faire mûrir, demander une
estimation, une critique et des améliorations, puis décider : refuser, faire un POC, ou lancer
un vrai projet (dépôt, équipes, Jira, kanban, sprint).

## Décision

### 1. Le tableau blanc

- Une vue « Idées », ouverte depuis l'onglet Direction, sans dépôt : des post-its (texte, lien),
  placés librement et déplaçables au doigt comme à la souris, regroupés en **idées**.
- Gardé dans `idees.json` du dossier de données de Polyagent.
- Le directeur lit le tableau et y ajoute des post-its (outils `idees`, `ajouter_note`).
- **Fait (partie 1)** : bouton « Idées » de l'onglet Direction ; post-its de quatre couleurs,
  déplacés par leur poignée (doigt ou souris), écrits sur place ; idées créées, renommées,
  supprimées (leurs post-its restent) ; une idée choisie met ses post-its en avant. API :
  `GET /api/idees`, `POST /api/idees/notes`, `/api/idees/idees`, `PATCH` et `DELETE` sur
  `/api/idees/notes/<id>` et `/api/idees/idees/<id>`. Le tableau se relit toutes les 5 s.

### 2. L'étude d'une idée

« Demander une étude » : le directeur réunit, chacun écrivant sa partie dans la fiche de l'idée :

| Agent                       | Sa partie                                                                   |
| --------------------------- | --------------------------------------------------------------------------- |
| Chef de projet              | grandes étapes, équipes, durée estimée (durées mesurées)                    |
| Directeur financier         | coût en jetons, budget                                                      |
| Responsable des compétences | rôles nécessaires, rôles manquants                                          |
| Chef innovation (au choix)  | améliorations, concurrents, idées voisines                                  |
| Critique                    | questions dures, risques, hypothèses à vérifier, raisons de ne pas le faire |

**Fait (partie 2)** : « Demander une étude » sur la fiche d'une idée (innovation au choix). Chaque
partie est demandée à son agent de l'onglet Direction, créé s'il n'existe pas : « Chef de projet
(études) » (`chef-etudes`), directeur financier, responsable des compétences, « Innovation
(idées) » (`innovateur-idees`), « Critique (idées) » (`critique-idees`). Ils lisent l'idée
(`lire_idee` : post-its, étude, durées mesurées par difficulté) et écrivent leur partie
(`ecrire_etude`) ; seuls les agents de l'onglet Direction écrivent. Toutes les parties écrites,
l'idée est « étudiée » et le directeur la résume à la personne.

### 3. La décision, toujours celle de la personne

- **Refuser / plus tard** : l'idée reste, avec son étude.
- **POC** : petit dépôt de démonstration, équipe réduite, durée courte, puis retour à la décision.
- **Lancer** : le directeur crée le dépôt et ouvre le projet ; préparation (ADR 0057), premières
  ADR écrites depuis l'étude, découpage et premier sprint (ADR 0058).

**Fait (partie 3)** : la fiche d'une idée propose « Lancer le projet », « Faire un POC », « Plus
tard » et « Refuser », avec le départ du dépôt (vide ou application web). POC et lancement créent
le dépôt (dossier tiré du titre, `-poc` pour un POC) avec `docs/idee.md` (post-its et étude) dans
son premier commit, l'ouvrent dans un onglet et y créent le chef de projet avec sa tâche : un POC
(équipe dev seule, une carte, un sprint court, prouvé ou non) ou les premières ADR, le découpage
et le premier sprint. Le directeur est prévenu ; pour un lancement, il prépare le projet avec la
personne (ADR 0057). API : `POST /api/idees/idees/<id>/decision`.

## Découpage

1. PR 1 : tableau blanc, post-its et idées, PC et téléphone ; outils `idees` et `ajouter_note`.
   ~2 h 30.
2. PR 2 : l'étude par les agents, fiche de l'idée. ~2 h.
3. PR 3 : la décision (POC, lancement et enchaînement). ~2 h 30.
