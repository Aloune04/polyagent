# Étude : catalogue d'équipes optionnelles et projets de toute taille

Date : 2026-11-11. Statut : décisions prises (§6), rien n'est implémenté.

## 1. Question

Polyagent livre cinq équipes (dev, design, marketing, juridique, recherche et innovation). Le chef de projet est écrit pour un produit logiciel. Comment servir n'importe quel projet, petit ou gros (déploiement, données, application mobile, documentation, simple script), sans alourdir les projets qui n'en ont pas besoin ?

## 2. État actuel (constats dans le code)

- **Format d'une équipe** : `packages/server/equipes/<id>.json` avec `nom`, `description`, `chef`, `ordre`, `roles` (voir `dev.json`, `juridique.json`). Les fiches de rôle sont dans `packages/server/equipes/roles/`.
- **Le chef doit être un rôle `outils: polyagent`**, sinon il est ignoré : `loadRoles` (`roles.ts:211-214`) efface `team.lead`. L'équipe fonctionne alors sans chef, le chef de projet crée ses agents directement.
- **Équipes et fiches propres au projet** : `.polyagent/equipes/` et `.polyagent/roles/` s'ajoutent à celles de Polyagent et remplacent celles du même identifiant (`roles.ts:195-208`).
- **Sélection par projet** : `{selected: []}` dans le dossier d'état (`setTeams`, `agents.ts:763-774`). **Sans ce fichier, toutes les équipes sont sélectionnées** (`selectedTeams`, `agents.ts:2508-2518`). Conséquence : toute équipe ajoutée au catalogue serait active dans tous les projets existants qui n'ont jamais fait de choix.
- **Création refusée** pour une équipe non sélectionnée (`agents.ts:1499`, `2489`).
- **Le chef de projet** propose « les équipes dont l'objectif a besoin et elles seules » (étape 3 de `chef-de-projet.md`), mais l'enchaînement de l'étape 7 est écrit en dur pour un produit logiciel : recherche, juridique, design, dev, marketing, juridique à nouveau. Une équipe nouvelle n'y a pas de place.

## 3. Proposition

### 3.1 Équipes optionnelles

Ajouter un champ facultatif `defaut` dans le JSON d'une équipe (`"defaut": false`). Règle : sans fichier de sélection, `selectedTeams` ne retient que les équipes dont `defaut` n'est pas `false`. Les projets existants gardent leur comportement, une équipe optionnelle ne s'active que si la personne ou le chef de projet la choisit.

### 3.2 Catalogue générique

Équipes à ajouter, toutes `defaut: false`, pensées pour n'importe quel projet :

| Équipe                   | Sert quand                                                | Rôles possibles                             |
| ------------------------ | --------------------------------------------------------- | ------------------------------------------- |
| Ops et déploiement       | il faut livrer : CI, conteneurs, hébergement, supervision | ingénieur CI/CD, ingénieur infra, SRE       |
| Data et IA               | le projet manipule des données ou un modèle               | ingénieur données, ingénieur IA, évaluateur |
| Produit et documentation | il faut cadrer, spécifier, documenter                     | product owner, rédacteur technique          |
| Mobile                   | l'application tourne sur téléphone                        | dev iOS, dev Android (ou cross-platform)    |

Chaque équipe suit la règle des 30 rôles existants : une fiche courte, des outils MCP choisis dans `outils.ts`, un chef de rôle `outils: polyagent` si l'équipe a plus de deux agents.

### 3.3 Équipe sur mesure

Quand aucune équipe du catalogue ne convient :

1. le chef de projet le dit dans son plan et propose l'équipe (nom, rôles, objectif) ;
2. après le oui de la personne, le coach de compétences écrit `.polyagent/equipes/<id>.json` et les fiches `.polyagent/roles/*.md` ;
3. l'équipe est propre au projet, jamais ajoutée au catalogue de Polyagent sans décision explicite.

### 3.4 Enchaînement lu dans les équipes

Aujourd'hui l'ordre vit dans la fiche du chef de projet. Proposition : chaque équipe porte ses relations dans son JSON (`apres`, `avant`, `quand`), par exemple `{"apres": ["design"], "quand": "l'objectif touche à l'interface"}`. L'étape 7 de la fiche devient : « suis les relations déclarées par les équipes choisies ». Une équipe nouvelle ou sur mesure s'insère sans modifier la fiche.

### 3.5 Taille du projet

La taille se règle par le nombre d'agents, pas par un réglage :

- **Petit** : le chef de projet et un ou deux agents, aucune équipe choisie. Le chef de projet sait déjà créer des agents sans chef d'équipe (« quatre au plus à la fois »).
- **Moyen** : une ou deux équipes, chef d'équipe seulement si l'équipe dépasse deux agents.
- **Gros** : un chef par équipe, plan en plusieurs étapes, coûts surveillés (`couts.ts`).

Le chef de projet propose la taille dans son plan et la personne la corrige.

## 4. Étapes

1. **Champ `defaut`** : lecture dans `readTeams`, `selectedTeams` filtre ; test « une équipe `defaut: false` n'est pas active sans choix », « et reste active si la personne l'a choisie ». Petite PR, aucun changement pour les projets existants.
2. **Fiche du chef de projet** : étape 7 lue dans les équipes (`apres`, `quand`) ; l'ordre actuel est écrit dans les cinq JSON existants pour garder le même comportement.
3. **Catalogue** : une équipe par PR, avec ses fiches, les premières choisies par la personne.
4. **Équipe sur mesure** : consigne dans la fiche du chef de projet et du coach ; aucune nouvelle API (le coach écrit déjà dans `.polyagent/`).

## 5. Risques

- **Équipe active par surprise** : traité par `defaut`. Sans lui, la première équipe ajoutée apparaît dans tous les projets.
- **Un chef de projet qui propose trop d'équipes** : la règle « elles seules » existe déjà ; l'ajouter au test du plan avec un projet de démo.
- **Fiches de rôle de qualité inégale** : une équipe du catalogue n'est livrée qu'après un essai sur un vrai projet, pas sur le banc seul.
- **Serveur MCP absent** : une fiche ne peut citer que les serveurs de `outils.ts` (8 serveurs et les services OpenLegi), le reste est ignoré. Une équipe qui a besoin d'un outil nouveau demande une PR sur `outils.ts` (voir l'étude du veilleur : « serveurs personnalisés »).

## 6. Décisions de la personne (2026-11-11)

1. Champ `defaut: false`.
2. Premières équipes : Ops et déploiement, puis Produit et documentation.
3. Équipe sur mesure : le chef de projet la montre à la personne avant que le coach l'écrive, comme le plan.
4. Relations entre équipes : `apres` et `quand` dans le JSON de chaque équipe (au mieux, à ajuster à l'essai).
