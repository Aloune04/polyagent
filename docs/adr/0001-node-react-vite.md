# 0001. Node.js + React + Vite en monorepo pnpm

- Statut : acceptée
- Date : 2026-10-07 (phase 0)

## Contexte

Le plan proposait React + Vite côté client et laissait ouvert un backend Java (Spring Boot +
pty4j). Le serveur doit piloter des pty, git, des builds Node et des serveurs Vite, et partager
ses types avec le client.

## Décision

- Serveur Node.js 22 en TypeScript (exécuté par `tsx`), avec `ws`, `node-pty`, `simple-git`,
  `chokidar`, `http-proxy-3`.
- Client React + Vite + TypeScript, xterm.js pour les terminaux.
- Monorepo pnpm à trois paquets : `shared` (types du protocole), `server`, `client`.
- Tests : Vitest côté serveur, Playwright de bout en bout dans un vrai navigateur.

## Conséquences

- Un seul langage et des types partagés : une modification du protocole casse la compilation
  des deux côtés, pas l'exécution.
- Le projet construit par les agents est lui aussi un projet Node : les builds Java ou autres
  restent à faire (voir la roadmap).
- `node-pty` est un module natif : il faut une chaîne de compilation C++ à l'installation.
