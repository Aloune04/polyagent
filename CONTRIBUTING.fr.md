# Contribuer à Polyagent

[English](CONTRIBUTING.md) · **Français**

Merci de vouloir aider. Polyagent est un prototype maintenu par une seule personne : les
contributions sont les bienvenues, mais les réponses peuvent prendre quelques jours.

## Avant de commencer

- **Un bug ou une idée** : ouvrez d'abord une [issue](../../issues/new/choose). Pour un
  changement important, discutons-en avant d'écrire le code.
- **Une faille de sécurité** : pas d'issue publique, voir [`SECURITY.fr.md`](SECURITY.fr.md).
- En contribuant, vous acceptez que votre code soit publié sous la licence [MIT](LICENSE) du
  projet.
- Le [code de conduite](CODE_OF_CONDUCT.fr.md) s'applique à tous les échanges.

## Conventions

- **Langue** : interface, documentation, ADR, messages de commit et de PR en **français**.
  Commentaires du code en **anglais**.
- **Décisions d'architecture** : toute décision passe par une ADR dans [`docs/adr/`](docs/adr/)
  (numérotée, avec un statut), ajoutée à l'index de `docs/adr/README.md`. Le code cite son ADR
  (`ADR-0049`) : lisez-la avant de modifier le comportement concerné.
- **Documentation** : `docs/spec.md` décrit le comportement et l'API, `docs/runbook.md` les
  réglages et variables d'environnement, `CHANGELOG.md` les changements notables. Mettez-les à
  jour avec le code.
- **Tests** : un changement de comportement s'accompagne d'un test (Vitest pour le serveur,
  Playwright pour l'interface).

## Mettre en place et vérifier

```bash
git clone https://github.com/Aloune04/polyagent.git
cd polyagent
pnpm install
pnpm dev                 # serveur (4000) + client Vite (5173)
```

Avant d'ouvrir une pull request, lancez ce que la CI lance :

```bash
pnpm format:check && pnpm lint && pnpm build && pnpm typecheck && pnpm test
pnpm test:e2e            # tests navigateur
```

Les terminaux des tests sont de vrais shells : si votre `~/.bashrc` est lent ou interactif,
des tests peuvent échouer chez vous sans échouer en CI. Sous Linux, pour vérifier comme la CI :
`docker compose run --rm --build verifications`. Détails : [`docs/developpement.md`](docs/developpement.md).

## Proposer une pull request

1. Forkez le dépôt et créez une branche à partir de `main`.
2. Faites des commits petits, avec un message en français qui dit le **pourquoi**.
3. Ouvrez la pull request vers `main` et remplissez le modèle. Les vérifications de la CI
   doivent passer.
4. Pour essayer Polyagent sans toucher à vos vrais projets, isolez les données comme l'explique
   `CLAUDE.md` (« Essayer Polyagent sans toucher aux vrais projets ») : relancer des agents
   dépense de vrais jetons.
