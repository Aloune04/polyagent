# Contributing to Polyagent

**English** · [Français](CONTRIBUTING.fr.md)

Thank you for wanting to help. Polyagent is a prototype maintained by a single person:
contributions are welcome, but answers may take a few days.

## Before you start

- **A bug or an idea**: open an [issue](../../issues/new/choose) first. For a large change, let's
  discuss it before you write the code. Issues and pull requests are welcome in English or French.
- **A security vulnerability**: no public issue, see [`SECURITY.md`](SECURITY.md).
- By contributing, you agree that your code is published under the project's [MIT](LICENSE)
  license.
- The [code of conduct](CODE_OF_CONDUCT.md) applies to every exchange.

## Conventions

- **Language**: the interface, documentation, ADRs and commit messages of the project are in
  **French**; code comments are in **English**. You may write your pull request in English: the
  maintainer will help with the French parts.
- **Architecture decisions**: every decision goes through an ADR in [`docs/adr/`](docs/adr/)
  (numbered, with a status), added to the index in `docs/adr/README.md`. The code cites its ADR
  (`ADR-0049`): read it before changing the behaviour concerned.
- **Documentation**: `docs/spec.md` describes the behaviour and the API, `docs/runbook.md` the
  settings and environment variables, `CHANGELOG.md` the notable changes. Update them with the
  code. The user-facing guides have an English version in `docs/en/`.
- **Tests**: a change of behaviour comes with a test (Vitest for the server, Playwright for the
  interface).

## Set up and check

```bash
git clone https://github.com/Aloune04/polyagent.git
cd polyagent
pnpm install
pnpm dev                 # server (4000) + Vite client (5173)
```

Before opening a pull request, run what the CI runs:

```bash
pnpm format:check && pnpm lint && pnpm build && pnpm typecheck && pnpm test
pnpm test:e2e            # browser tests
```

The test terminals are real shells: if your `~/.bashrc` is slow or interactive, some tests may
fail on your machine without failing in CI. On Linux, to check as the CI does:
`docker compose run --rm --build verifications`. Details (in French):
[`docs/developpement.md`](docs/developpement.md).

## Proposing a pull request

1. Fork the repository and create a branch from `main`.
2. Make small commits, with a message that says **why**.
3. Open the pull request against `main` and fill in the template. The CI checks must pass.
4. To try Polyagent without touching your real projects, isolate its data as `CLAUDE.md` explains
   (« Essayer Polyagent sans toucher aux vrais projets »): restarting agents spends real tokens.
