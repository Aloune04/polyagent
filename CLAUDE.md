# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Polyagent (nom de paquet historique : `multi-ide`) est un IDE où plusieurs agents IA codent en
parallèle, chacun dans son terminal, son git worktree et sa branche, organisés en équipes (directeur,
chef de projet, chefs d'équipe, agents), avec un schéma et un aperçu live reliés.

## Langue et conventions

- Interface, documentation, ADR, messages de commit et PR : **en français**. Commentaires du code :
  en anglais. Tout texte affiché passe par `t()` ou `rich()` (`lib/i18n.tsx`), avec son anglais dans
  `packages/client/src/i18n/en/` (ADR-0084) ; `pnpm lint` le vérifie.
- Toute décision d'architecture passe par une ADR dans `docs/adr/` (numérotée, avec statut). Le code
  cite souvent son ADR (`ADR-0049`) : la lire avant de modifier le comportement concerné.
- `docs/spec.md` décrit le comportement et l'API, `docs/runbook.md` les réglages et variables
  d'environnement.

## Commandes

```bash
pnpm install
pnpm dev                 # serveur tsx watch (port 4000) + client Vite (port 5173)
pnpm demarrer            # page compilée servie par le serveur + chef de projet + directeur
pnpm typecheck           # tsc sur les trois paquets
pnpm lint                # ESLint
pnpm format:check        # Prettier (pnpm format pour corriger)
pnpm build               # tsc (serveur) + vite build (client)
pnpm test                # Vitest du serveur (vrais pty, vrais git)
pnpm test:e2e            # Playwright (ports 4100/5174, workers: 1)
```

Un seul test :

```bash
cd packages/server && npx vitest run test/build-tests.test.ts
cd packages/server && npx vitest run test/agents.test.ts -t "nom du test"
npx playwright test e2e/board.spec.ts --project=desktop
```

La CI (`.github/workflows/verifications.yml`) lance dans l'ordre : `format:check`, `lint`, `build`,
`typecheck`, `test`, puis `build` + `test:e2e`. Sous Windows, plusieurs tests serveur échouent
(ils lancent `bash`, que `node-pty` ne trouve pas) : pour vérifier comme la CI, sous Linux,
`docker compose run --rm --build verifications`.

## Essayer Polyagent sans toucher aux vrais projets

`pnpm demarrer` s'ouvre sur l'écran d'accueil (ADR-0060) : rien ne tourne avant le choix d'un
projet. Mais « Reprendre la dernière session », un projet récent, `--projet` ou
`POLYAGENT_ACCUEIL=non` **relancent les agents existants** (ADR-0020) : vrais jetons dépensés,
fichiers modifiés. Pour un essai, isoler les données :

```bash
MULTI_IDE_DATA="$TEMP/polyagent-essai/donnees" MULTI_IDE_FOLDER="$TEMP/polyagent-essai/projets" \
  pnpm demarrer --sans-chef --sans-directeur --sans-navigateur
```

Les données (réglages, worktrees, état des projets) sont par défaut dans `.workspaces/` (ignoré par
git) ; au premier lancement le projet de démo `templates/demo-app` y est créé.

## Architecture

Monorepo pnpm à trois paquets :

- `packages/shared` : types du protocole client/serveur (`AgentInfo`, `BuildState`…). Changer un
  type casse la compilation des deux côtés.
- `packages/server` : Node 22 + TypeScript exécuté par `tsx` (pas d'étape de compilation).
- `packages/client` : React 19 + Vite, xterm.js, Monaco, React Flow (`@xyflow/react`).

### Serveur

- `index.ts` assemble tout : `Settings` (`reglages.json`, secrets dans le trousseau),
  `TerminalManager` (un pty `node-pty` par terminal, limite globale de terminaux), `ProjectHost`
  (les projets ouverts), puis `createApp` (`app.ts` : routes HTTP + WebSocket). Le serveur n'écoute
  que sur `127.0.0.1`.
- `host.ts` ouvre plusieurs projets à la fois (onglets) et l'onglet Direction ; chaque requête porte
  son projet (en-tête ou paramètre `projet`).
- `workspace.ts` gère le dépôt d'un projet : worktrees des agents dans
  `.workspaces/depots/<projet>/agents/<nom>` (`.workspaces/agents/<nom>` pour la démo) sur la branche `agent/<nom>`, `node_modules` du projet
  de base relié par jonction, dossier d'état (`state/`) **hors du dépôt** pour tout ce qu'un agent ne
  doit pas pouvoir réécrire (tableau, plan, vérifications, script de préparation).
- `agents.ts` (le plus gros module) est le cycle de vie d'un agent : création du worktree,
  préparation, lancement de l'IA dans son terminal, statut lu par les hooks de Claude Code et
  `activity.ts`, veille et réveil, renvoi des erreurs de build tapées dans le terminal, escalade de
  modèle, clear avec passation, fusion (fast-forward seulement, build vert), push séparé.
- `build.ts` : `BuildRunner` par agent. Changements groupés (600 ms), copie figée dans `stage/`,
  build, puis tests (au plus 2 séries de tests à la fois pour tout le serveur, `Slots`). Seul un
  build réussi alimente l'aperçu live (`live.ts`, un serveur Vite par agent) et `last-good`.
  `scope.ts` décide si une erreur rouge est bien celle de l'agent (ADR-0043).
- `history.ts` : chaque étape devient un commit sous `refs/multi-ide/history/<agent>` (replay).
- `board.ts` + `jira*.ts` : tableau agile (`tableau.json`), sprints, Jira Cloud et Server derrière
  une même interface.
- `mcp/polyagent-mcp.mjs` : serveur MCP par lequel les chefs et le directeur agissent (créer un
  agent, démarrer une carte, vider un contexte…). Il appelle l'API HTTP du serveur.
- `equipes/` : équipes et fiches de rôle fournies (JSON + Markdown). `fake-agents/` : agents
  factices pour tester sans IA.
- `providers.ts` : Claude Code, Codex, Gemini, Aider ; seul Claude Code a ses jetons mesurés
  (`couts.ts`, lus dans `~/.claude/projects/*/*.jsonl`).

### Client

`App.tsx` tient l'état et les WebSocket ; `components/` a un composant par vue (grille de
terminaux, `SchemaView`, `PreviewPanel`, `BoardView`, `PlanView`, réglages par onglet). La page est
aussi une PWA (téléphone via Tailscale, ADR-0053).

### Tests

- `packages/server/test/*.test.ts` : Vitest sur de vrais pty et de vrais dépôts git temporaires ; les
  scripts `fixtures-*.mjs` jouent un faux build, de faux tests, une fausse IA.
- `e2e/*.spec.ts` : Playwright contre un serveur dédié (ports 4100/5174, son propre dossier de
  données) ; tests un par un car ils partagent les terminaux.
