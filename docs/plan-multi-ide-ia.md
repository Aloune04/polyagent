# Multi-IDE pour l'IA — plan du prototype

> Document de référence à donner à Claude Code au début du projet.

## 1. Vision

Une interface de développement où plusieurs agents IA travaillent en parallèle, chacun dans son propre terminal, sur une tâche différente. L'utilisateur suit l'avancement de deux façons, reliées entre elles :

- **Vue schéma** : graphe d'architecture (composants, modules, dépendances) qui se construit au fur et à mesure. Chaque nœud a un état : à faire, en cours, terminé, erreur.
- **Vue réelle** : le vrai front en direct dans un aperçu, qui se construit sous les yeux de l'utilisateur (comme un tableau qui se remplit pendant une macro VBA).

Le tout avec un flux de développement sérieux : build vérifié, commits git, revue des diffs.

## 2. Principes directeurs

1. L'aperçu n'affiche jamais du code qui ne compile pas : il garde la dernière version valide.
2. Un agent = un git worktree = une branche = un terminal. Aucun partage de répertoire entre agents.
3. Rien n'est commité sans build réussi, et rien n'est fusionné sans validation de l'utilisateur.
4. Le schéma et l'aperçu sont liés : un clic sur un nœud met en évidence l'élément dans le rendu, et inversement.
5. Prototype d'abord, sur un seul projet front, avant d'ajouter le backend.

## 3. Stack proposée (prototype)

| Couche    | Choix                                     | Remarque                                          |
| --------- | ----------------------------------------- | ------------------------------------------------- |
| Frontend  | React + Vite + TypeScript                 |                                                   |
| Terminaux | xterm.js (client), node-pty (serveur)     | pty réel, pas une simulation                      |
| Schéma    | React Flow                                | graphe interactif avec états                      |
| Aperçu    | iframe sandboxée + serveur Vite par agent | rechargement à chaud                              |
| Backend   | Node.js + WebSocket                       | simple git, chokidar pour surveiller les fichiers |
| Git       | git worktree + simple-git                 |                                                   |
| Agents    | CLI d'agent de code lancé dans le pty     | agents factices au début pour tester l'interface  |

Un backend Java (Spring Boot + pty4j) reste possible plus tard, mais Node est plus rapide pour le prototype.

## 4. Composants

- **Orchestrateur** : crée, démarre, arrête les agents et suit leur état.
- **Service terminal** : un pty par agent, relié au navigateur par WebSocket.
- **Gestionnaire d'espaces de travail** : crée un worktree et une branche par agent.
- **Build runner** : lance le build après chaque série de modifications et publie le statut (en cours, réussi, échec) avec les erreurs.
- **Gestionnaire d'aperçu** : un serveur de dev par agent, allocation des ports, mémorise le dernier rendu valide.
- **Modèle du graphe** : nœuds, liens, états, commits associés.
- **Service git** : commit, diff, revert, puis merge et push.
- **Interface vocale** : capture du micro, transcription, envoi du texte à l'orchestrateur, réponse parlée.

## 5. Flux d'un agent

1. L'utilisateur crée une tâche et l'assigne à un agent.
2. Le worktree et la branche sont créés, le terminal s'ouvre.
3. L'agent écrit du code, le watcher détecte les fichiers modifiés.
4. Le build runner compile : en cas d'échec, l'erreur est renvoyée à l'agent (boucle de correction) et le nœud passe en erreur.
5. En cas de succès, l'aperçu se met à jour, le nœud passe en terminé et un commit est proposé.
6. L'utilisateur relit le diff puis valide, corrige ou annule.
7. Les branches validées sont fusionnées, avec détection des conflits entre agents.

## 6. Interface

- Barre du haut : nom du projet, nombre d'agents actifs.
- Zone centrale : schéma et aperçu live, en onglets ou côte à côte selon l'écran.
- Zone basse ou latérale : un terminal par agent, avec pastille de statut.
- Panneau diff et commit ouvert depuis un nœud ou un agent.
- Sur mobile : une seule colonne (schéma, aperçu, terminaux empilés).

## 7. Phases

**Phase 0 — Socle**

- Monorepo (client + serveur), lint, scripts de lancement.

**Phase 1 — Grille de terminaux**

- Créer et fermer des terminaux, un pty par terminal, affichage dans xterm.js via WebSocket.
- Critère : trois terminaux indépendants en parallèle.

**Phase 2 — Worktrees et git**

- Un worktree et une branche par agent, commit, diff, revert.
- Critère : deux agents modifient le même fichier sans se gêner.

**Phase 3 — Build et statuts**

- Build runner, statuts affichés, conservation de la dernière version valide.
- Critère : une erreur de compilation ne casse pas l'aperçu.

**Phase 4 — Aperçu live**

- Serveur Vite par agent, iframe, mise en évidence des éléments nouveaux.
- Critère : on voit un composant apparaître pendant que l'agent l'écrit.

**Phase 5 — Schéma d'architecture**

- Graphe React Flow, états des nœuds, liens avec l'aperçu et les fichiers.
- Critère : clic sur un nœud, le fichier et l'élément du rendu s'ouvrent.

**Phase 6 — Boucle de correction, merge, push**

- Renvoi automatique des erreurs à l'agent, fusion, push vers GitHub ou GitLab.

**Phase 7 — Replay et évaluation de Theia**

- Timeline pour rejouer la construction.
- Décider si on migre vers Eclipse Theia (éditeur, debug, extensions) en intégrant le schéma et l'aperçu comme widgets.

**Phase 8 — Commande vocale**

- Reconnaissance vocale (Web Speech API pour le prototype, Whisper ensuite), push-to-talk d'abord, transcription affichée à l'écran.
- L'orchestrateur expose des outils : créer ou arrêter un agent, lire un statut, commit, revert, merge, centrer l'affichage sur un nœud.
- Réponse vocale avec `speechSynthesis`.
- Confirmation orale obligatoire avant les actions risquées (merge, push, revert) : l'orchestrateur reformule et attend un « oui ».
- Critère : « Où en est l'agent 2 ? » donne une réponse parlée, et « Montre-moi le nœud API » centre le schéma et l'aperçu.

## 8. Points ouverts

- **Source du schéma** : comment le dériver ? Analyse des imports, AST, ou déclaration par l'agent. À trancher en phase 5.
- **Sécurité** : les agents exécutent des commandes. Prévoir un sandbox (conteneur ou utilisateur restreint) et une liste de commandes autorisées.
- **Backend Java** : builds Maven/Gradle plus lents, à gérer avec un statut « build en cours » clair.
- **Conflits entre agents** : stratégie de fusion et ordre de merge.
- **Ressources** : plusieurs serveurs de dev en parallèle consomment de la mémoire, prévoir une limite d'agents actifs.
- **Voix** : fiabilité de la reconnaissance en français et des noms techniques (composants, branches), d'où l'affichage de la transcription et la confirmation avant action risquée.

## 9. Hors périmètre du prototype

Multi-utilisateur, authentification, hébergement cloud, support de plusieurs langages côté build, extensions tierces.

## 10. Premier prompt suggéré pour Claude Code

> Lis plan-multi-ide-ia.md. Initialise le monorepo (phase 0) avec React + Vite + TypeScript côté client et Node.js côté serveur. Puis implémente la phase 1 : une grille de trois terminaux xterm.js reliés à des pty node-pty par WebSocket. Propose un plan d'implémentation avant de coder.
