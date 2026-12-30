# Évaluation d'Eclipse Theia (phase 7)

Question du plan : faut-il migrer le prototype vers Eclipse Theia (éditeur, debug, extensions)
en intégrant le schéma et l'aperçu comme widgets ?

**Recommandation : rester sur React + Vite et intégrer l'éditeur Monaco directement.** Revenir à
Theia seulement si le débogage et les extensions VS Code deviennent prioritaires : l'essai n'a
trouvé aucun blocage technique, le coût est le poids et le cadre imposé.

## Ce qui a été testé

Essai réalisé le 8 octobre 2026 avec **Theia 1.76.0** (sortie le 24 septembre 2026, une version
par mois). Application navigateur minimale : éditeur Monaco, explorateur, terminal, débogage,
marqueurs, préférences, hôte d'extensions VS Code. Plus une extension maison qui ouvre un widget
React contenant un vrai graphe React Flow et une iframe d'aperçu, et une petite extension VS Code
locale.

![Theia avec le widget schéma + aperçu, le terminal et l'extension VS Code](theia-spike.png)

Tout a fonctionné du premier coup : graphe React Flow, script dans l'iframe, éditeur, terminal,
commande et barre d'état de l'extension VS Code, aucune erreur dans la console.

## Mesures

| Mesure                                 | Theia (essai)                            |
| -------------------------------------- | ---------------------------------------- |
| Installation à froid                   | 80 s                                     |
| `node_modules`                         | 452 Mo, 894 paquets (dont 45 `@theia/*`) |
| Build de production (esbuild)          | 8 s                                      |
| Fichier JS principal                   | 14,7 Mo (3,8 Mo compressé)               |
| Démarrage du serveur                   | ~2 s                                     |
| Affichage de l'interface               | ~4 s                                     |
| Mémoire du navigateur après chargement | 104 à 117 Mo                             |
| Mémoire côté serveur, un utilisateur   | ~400 Mo (+ ~130 Mo par onglet connecté)  |

Non testé, car le réseau de l'essai bloquait Open VSX : les vraies extensions (débogueurs
js-debug ou debugpy, langages). Le débogage est installé (menu Run, vue Debug) mais aucune
session n'a été lancée. La place de marché de Microsoft n'est pas accessible depuis Theia, et
certaines extensions Microsoft (Pylance, C# Dev Kit, Live Share) sont réservées à VS Code.

## Compatibilité avec notre code

- **React** : Theia attend React 19, comme notre client. React Flow s'intègre sans conflit.
- **Widgets** : chaque vue demande une classe de widget, une contribution de vue, un module
  d'injection (inversify) et une déclaration dans `package.json`. Environ 110 lignes pour un
  widget simple.
- **Mise en page** : React Flow calcule son cadrage alors que le panneau fait encore 0 px de
  large ; il a fallu relancer `fitView` à l'affichage. Ce genre d'ajustement serait à refaire
  pour chaque vue.
- **Outils** : plus de Vite ni de rechargement à chaud pour notre interface ; Theia construit
  avec esbuild (`theia build --watch`).
- **Terminaux** : Theia a ses propres terminaux xterm, mais nos terminaux d'agents (worktree,
  build, renvoi des erreurs) seraient à brancher sur son système de processus.

## Pour et contre

**Pour Theia**

- Débogage, recherche, git, problèmes, tâches, extensions Open VSX et raccourcis clavier fournis.
- Mise en page à onglets et panneaux déplaçables déjà faite.
- Projet actif, avec des paquets IA et MCP qui évoluent vite.

**Contre**

- Poids : ~450 Mo de dépendances, 15 Mo de JavaScript, ~400 Mo de mémoire serveur par
  utilisateur. Gênant pour l'installeur et surtout pour l'accès multi-appareils.
- Notre interface multi-agents (grille de terminaux, schéma, aperçu, timeline) deviendrait un
  panneau parmi d'autres dans une interface type VS Code, alors que c'est le cœur du produit.
- Cadre imposé (inversify, widgets Lumino, contributions) et mises à jour mensuelles à suivre.

## Ce que l'on fait à la place

1. **Monaco dans notre interface** : remplacer la vue fichier en lecture seule par l'éditeur
   Monaco (paquet `@monaco-editor/react`), avec coloration et autocomplétion TypeScript, CSS et
   JSON. Coût faible, même éditeur que VS Code et Theia.
2. **Garder des composants indépendants** : schéma, aperçu et timeline restent des composants
   React sans dépendance au serveur de l'IDE. Si l'on migre un jour, ils se placent tels quels
   dans des widgets Theia (c'est ce que l'essai a vérifié).
3. **Réévaluer** si l'un de ces besoins devient prioritaire : déboguer le code des agents, gérer
   d'autres langages que TypeScript (Java, Python), ou utiliser des extensions VS Code. Piste
   intermédiaire à évaluer alors : `@codingame/monaco-vscode-api`, qui apporte les services et
   extensions VS Code à Monaco sans Theia (non testé).
