# 0067. Les terminaux d'agents ne demandent jamais de phrase de passe SSH

- Statut : acceptée, faite (2026-12-11)
- Date : 2026-12-11
- Complète : ADR-0056 (garde-fous des agents), ADR-0066 (script d'installation)

## Contexte

Sur un PC dont le `~/.bashrc` lance `ssh-add` ou démarre un nouveau `ssh-agent` (courant en
entreprise), chaque terminal d'agent, qui est un shell interactif, attendait la phrase de passe de
la clé. La commande `claude` n'était jamais lancée : les agents restaient « au repos ». Un agent
demandé avec `shell: "bash"` (le Directeur, via le choix de terminal de la page) était lancé dans
`/bin/bash`, qui lit toujours ce `~/.bashrc`, quoi qu'on mette dans la variable `SHELL`.

Un agent n'a pas besoin de la clé SSH de la personne : git passe par le jeton du projet et Claude
Code refuse `git push` (ADR-0056).

## Décision

- Au démarrage, le serveur écrit dans `<données>/terminal-agents/` de faux `ssh-add` et
  `ssh-agent` (ils ne font rien) et un fichier de démarrage bash minimal : nvm, `~/.local/bin`,
  prompt.
- Le terminal d'un agent (et lui seul) reçoit ces faux en tête du `PATH` ; si son shell est bash,
  il est lancé avec `--rcfile` sur ce fichier au lieu de lire `~/.bashrc`. Les terminaux ouverts
  par la personne ne changent pas.
- `POLYAGENT_BASHRC_AGENTS=oui` : les agents lisent `~/.bashrc` (les faux `ssh-add` restent).
- Rien n'est enregistré : la clé reste dans l'agent SSH de la session de la personne ; Polyagent
  ne connaît ni la clé ni sa phrase de passe. Rien à régler sur un autre PC.
- `scripts/lancer.sh` charge nvm si `node` manque dans le PATH : un raccourci du bureau ne lit pas
  `~/.bashrc`.
- Rien pour Windows (pas de `ssh-add` en invite de commandes).

## Conséquences

- Un agent ne peut pas utiliser la clé SSH passphrase-protégée de la personne : voulu.
- Un agent qui a besoin de variables du `~/.bashrc` doit les recevoir autrement ou utiliser
  `POLYAGENT_BASHRC_AGENTS=oui`.
