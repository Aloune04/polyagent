# Étude : niveau de difficulté des tâches et choix du modèle

Date : 2026-11-02. Statut : mise en œuvre (difficulté de 1 à 4 et table des modèles, ADR 0040).

## 1. Question

Quand le chef de projet distribue les tâches (`creer_agent`), il devrait évaluer la difficulté de chacune et la relier au modèle choisi, pour garder la qualité là où elle compte et réduire le coût en tokens ailleurs.

## 2. État actuel de Polyagent (constats dans le code)

- Le modèle d'un agent vient du rôle (`modele` dans la fiche du rôle, `roles.ts:77`) ou de la demande de création (`agents.ts:449-452`). Il est passé à l'IA par `--model` (`agents.ts:504-508`) et peut être changé à chaud (`setModel`, `agents.ts:812`).
- Aucune notion de difficulté : le chef choisit le modèle sans grille ni mesure.
- `couts.ts` mesure déjà les tokens par agent, pondérés (entrée 1, écriture cache 1,25, lecture cache 0,1, sortie 5), à partir des conversations de Claude Code. Cette mesure sert de base pour juger l'efficacité.
- La pondération est relative à un token d'entrée du même modèle : elle ne compare pas les prix entre modèles. Il faut y ajouter un tarif par modèle.

## 3. Ce que dit la recherche

Les chiffres viennent surtout de blogs et des résumés des articles : à vérifier sur les sources d'origine avant de s'y fier.

- **Routage par difficulté (RouteLLM)** : un routeur choisit entre un modèle fort et un modèle faible selon la requête. Réductions de coût annoncées de 2x à plus de 3x à qualité proche (95 % du modèle fort) sur des benchmarks de conversation. [Berkeley Sky](https://sky.cs.berkeley.edu/project/routellm/), [article](https://arxiv.org/pdf/2406.18665v2)
- **Cascade (FrugalGPT)** : on interroge d'abord le modèle bon marché et on monte seulement si la réponse n'est pas fiable. Économies annoncées de 50 à 98 %, mais le coût grandit avec le nombre d'essais. [nexos.ai](https://nexos.ai/blog/frugal-gpt/)
- **Découpe par rôle dans les systèmes d'agents** : le modèle le plus fort planifie et relit, un modèle intermédiaire code, le moins cher explore et cherche. Mettre un petit modèle sur la planification produit des sous-tâches que les suivants ne peuvent plus rattraper. [Augment](https://augmentcode.com/guides/ai-model-routing-guide), [beam.ai](https://beam.ai/agentic-insights/which-claude-model-ai-agents)
- **Réserves utiles** :
  - Sous environ 500 appels d'agents par jour, un classifieur de routage coûte plus à maintenir qu'il ne fait économiser : une affectation statique par rôle suffit. [Augment](https://augmentcode.com/guides/ai-model-routing-guide)
  - Le niveau d'effort (réflexion) compte autant que le modèle : à effort maximal, un petit modèle peut coûter plus cher. Il faut mesurer le coût par tâche. [Augment](https://augmentcode.com/guides/ai-model-routing-guide)
  - Le prompt système et les outils ajoutent un coût fixe par appel, souvent plus lourd que l'écart entre modèles. Le cache de prompt est donc un levier majeur.
- **Exemple open source** : `better-model` route les sous-agents par mots-clés (Haiku pour la recherche, Sonnet pour le code, Opus pour l'orchestration et la relecture). Chiffres non vérifiés. [dépôt](https://gh.mise.run.place/talkstream/better-model)

## 4. Proposition

### 4.1 Grille de difficulté (le chef la remplit pour chaque tâche)

| Niveau | Nature de la tâche                                           | Exemples                                  | Modèle conseillé                         |
| ------ | ------------------------------------------------------------ | ----------------------------------------- | ---------------------------------------- |
| 1      | Mécanique, périmètre connu, 1 ou 2 fichiers                  | renommage, coquille, mise à jour de texte | petit (Haiku)                            |
| 2      | Fonctionnalité bornée, schéma déjà tranché                   | écran à partir d'une maquette, route CRUD | intermédiaire (Sonnet)                   |
| 3      | Plusieurs modules, règle de sécurité ou juridique, migration | passerelle de règles, RLS, audit          | intermédiaire avec effort élevé, ou fort |
| 4      | Décision d'architecture, ambiguïté, relecture finale         | nouvel ADR, revue de sécurité             | fort (Opus)                              |

Critères chiffrés que le chef note : nombre de fichiers et de modules touchés, présence d'un ADR déjà écrit, risque (données client, droits, argent), besoin de décider plutôt qu'exécuter.

### 4.2 Où l'inscrire

- Paramètre `difficulte` (1 à 4) et `justification` (une phrase) dans `creer_agent`. Le serveur en déduit un modèle par défaut à partir d'une table dans les réglages (`difficulte` vers `modele`), que le chef peut surcharger en le disant.
- Le niveau d'effort reste un paramètre séparé.
- Journaliser difficulté, modèle et tokens pondérés par tâche (`couts.ts`), pour comparer.

### 4.3 Boucle de correction

- Escalade : si un agent de niveau ≤ 2 échoue deux fois (tests rouges, relance du chef), la tâche remonte d'un niveau, avec le contexte déjà produit (cascade).
- Rétrogradation : si une tâche de niveau 3 ou 4 se termine sans friction et avec peu de tokens, le chef note que le niveau était trop haut. Après quelques tâches, on ajuste la table.
- Les relectures juridiques, de sécurité et d'architecture restent au niveau 4, sans rétrogradation automatique.

### 4.4 Réduire les tokens en parallèle

- Donner à chaque agent un contexte minimal (fichiers et ADR utiles) plutôt que tout `CLAUDE.md` du dépôt quand la tâche est de niveau 1 ou 2.
- Garder un préfixe de prompt stable pour profiter du cache (lecture à 0,1).
- Éviter de relancer un agent de zéro pour une correction : reprendre sa conversation.
- Ajouter un tarif par modèle dans `couts.ts` pour exprimer le coût en euros et non en tokens pondérés seulement.

## 5. Mesure du résultat

Indicateurs par étape : coût total (€), tokens pondérés par tâche, taux d'échec et d'escalade par niveau, temps. Première cible : baisser le coût par tâche sans hausse du taux d'échec. Essai : deux séries de tâches comparables, une avec modèle unique, une avec la grille.

## 6. Risques

- Le chef surestime ou sous-estime la difficulté : d'où l'escalade et le suivi des écarts.
- Un seul classifieur appris est inutile à notre volume : commencer par la grille statique.
- Les noms de modèles et les prix changent : lire la table depuis les réglages, jamais en dur.

## 7. Suite proposée

1. Décider de la grille et de la table niveau vers modèle (directeur). Fait : 1 Haiku, 2 Sonnet, 3 Sonnet, 4 Opus, modifiable dans les réglages (`PUT /api/settings/difficulte`). Le niveau 3 est sur Sonnet parce que le niveau d'effort n'existe pas encore dans Polyagent.
2. Ajouter `difficulte` à `creer_agent` et la table dans les réglages. Fait, avec un badge de couleur par niveau sur chaque agent.
3. Ajouter le tarif par modèle et le tableau coût par niveau dans `couts.ts`. Fait : tarifs en dollars par million de jetons d'entrée (`PUT /api/settings/tarifs`), tableau dans Réglages > Coûts.
4. Mesurer sur une étape, puis ajuster. À faire, protocole ci-dessous.

Pas encore faits : l'escalade et la rétrogradation (4.3), le contexte minimal pour les niveaux 1 et 2 (4.4), le niveau d'effort.

## 8. Protocole de mesure

Avant de commencer, vérifier les tarifs de Réglages > Coûts. Les valeurs par défaut suivent les prix d'Anthropic de novembre 2026, en dollars par million de jetons d'entrée : Haiku 5.5 0,10, Sonnet 5.5 2, Opus 5.5 4, Fable 5.2 8 ; la génération 4 (Haiku 4.5 1, Sonnet 4.6 3, Opus 4.x 5) sous les noms `haiku-4`, `sonnet-4`, `opus-4`.

1. Choisir deux séries de tâches comparables (même projet, même nombre de tâches, même répartition entre simples et difficiles).
2. Série A, modèle unique : le chef crée tous ses agents avec le même modèle, sans `difficulte`.
3. Série B, avec la grille : le chef note chaque tâche avec `difficulte` et `justification`, sans imposer de modèle.
4. Relever pour chaque série, dans Réglages > Coûts : le coût total, le coût par niveau, les tokens pondérés par tâche.
5. Relever à la main : le nombre de tâches à reprendre (tests rouges, relance du chef, correction demandée) et le temps total.
6. Comparer. La grille est validée si le coût par tâche baisse sans hausse du taux de reprise. Si des tâches de niveau 1 ou 2 sont reprises souvent, monter leur niveau ou leur modèle ; si des tâches de niveau 3 ou 4 passent sans friction avec peu de tokens, baisser le modèle du niveau dans la table.
7. Garder le résultat dans ce document (tableau des deux séries, décision prise).
