# Développer Polyagent

Pour travailler sur le code de Polyagent lui-même. Les conventions (langue, ADR) et
l'architecture sont aussi dans [CLAUDE.md](../CLAUDE.md).

## Lancer en développement

```bash
pnpm install
pnpm dev        # serveur (port 4000) + client Vite (port 5173), rechargement à chaud
```

Puis http://localhost:5173. `pnpm demarrer --dev` fait de même avec l'écran d'accueil et
l'ouverture de la page.

## Scripts

| Commande                    | Rôle                                           |
| --------------------------- | ---------------------------------------------- |
| `pnpm dev`                  | serveur (port 4000) + client Vite (port 5173)  |
| `pnpm demarrer`             | page compilée, écran d'accueil, ouvre la page  |
| `pnpm typecheck`            | vérification TypeScript de tous les paquets    |
| `pnpm lint` / `pnpm format` | ESLint / Prettier                              |
| `pnpm test`                 | tests du serveur (Vitest, vrais pty)           |
| `pnpm test:e2e`             | tests navigateur (Playwright, bureau + mobile) |

## Structure

```
packages/
  shared/   types du protocole client/serveur
  server/   HTTP + WebSocket, un pty node-pty par terminal, commandes vocales
  client/   React + Vite, grille de terminaux xterm.js, schéma, aperçu, Monaco
  server/fake-agents/  agents factices (scénarios « composant », « erreur », « question »)
  server/equipes/      rôles et équipes fournis (équipes dev, design, marketing, leurs chefs,
                       chef de projet)
  server/mcp/          serveur MCP des outils des chefs
templates/demo-app/    projet React sur lequel travaillent les agents
e2e/        tests Playwright
docs/       spécification, ADR, runbook, roadmap, guide de test
.workspaces/           (généré) projet de base, worktrees des agents, builds
```

## Règles appliquées

- Chaque agent travaille dans son worktree (`.workspaces/depots/<projet>/agents/<agent>`,
  `.workspaces/agents/<agent>` pour la démo) sur la branche
  `agent/<agent>` ; la branche `main` du projet n'est jamais modifiée par un agent.
- Le build (`npm run build` du projet : `tsc --noEmit && vite build`) se relance après chaque
  série de modifications. Un build pendant lequel des fichiers ont changé est ignoré.
- Chaque build tourne sur une copie des sources prise à son démarrage : son résultat
  correspond toujours à un état cohérent des fichiers, même si l'agent continue d'écrire.
- Un build en échec ne remplace jamais l'aperçu : il garde la dernière version valide.
- L'aperçu live (`.workspaces/state/live/<agent>`) ne reçoit que les sources d'un build
  réussi ; Vite les recharge à chaud, sans jamais afficher de code qui ne compile pas.
- Le commit est refusé tant que le build des fichiers actuels n'a pas réussi.

## Vérifier sous Linux avec Docker

Sous Windows, plusieurs tests du serveur ne passent pas (ils lancent `bash`, que `node-pty` ne
trouve pas sans chemin complet). Pour les lancer comme le fait GitHub, dans un Linux propre :

```bash
docker compose run --rm --build verifications
```

Cela construit l'image (`Dockerfile` : Node 22, git, outils de compilation de `node-pty`) puis
lance le format, le lint, les types et les tests serveur. Docker Desktop doit être démarré.
