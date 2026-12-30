# 0038. Mode auto limité : les autorisations sans risque, rien d'autre

- Statut : acceptée
- Date : 2026-11-11
- Complétée par : ADR 0042 (vérifications déclarées), ADR 0046 (réponse par défaut), proposées

## Contexte

Les attentes d'une réponse de la personne ont coûté 3 h 20 sur 6 h de travail (relevé du 23
octobre). Beaucoup de ces demandes sont des autorisations de commandes qui ne font que lire le
projet ou le vérifier (`git status`, `pnpm test`). Mais valider à la place de la personne est
sensible : une commande mal lue qui supprime, pousse ou installe ne se défait pas toujours. Les
fusions dans `main`, les pushs, les dépenses, les données personnelles et les suppressions restent
à la personne (ADR 0025).

## Décision

Un mode auto, par projet, **éteint par défaut et éteint après chaque redémarrage** (jamais
enregistré). Il ne fait qu'une chose : répondre « oui, cette fois » (le premier choix du menu,
jamais « ne plus demander ») à une demande d'autorisation d'une **commande Bash qui lit ou vérifie
le projet**.

- La liste est courte et lue mot à mot (`packages/server/src/auto-validation.ts`) : `pwd`, `ls`,
  `cat`/`head`/`tail`/`wc` sur un chemin du dossier de l'agent, `git status`/`diff`/`log`/`show`/
  `ls-files`/`rev-parse`, `git branch` pour lister, `git remote -v`, les scripts `test`, `lint`,
  `typecheck`, `build` et `format:check` de `pnpm`/`npm`, `npx tsc --noEmit`, `vitest run`,
  `eslint .`, `prettier --check .`.
- Jamais : un caractère du shell (enchaîner, rediriger, substituer, quoter), un chemin qui sort du
  dossier ou qui désigne un secret (`.env`, `.npmrc`, clés, jetons), un drapeau qui écrit ou lance
  un autre programme (`--output`, `--ext-diff`, `--fix`, `--write`), une commande qui installe,
  supprime, écrit, pousse, commite ou parle à internet.
- Un menu qui n'est pas une commande Bash (un fichier à modifier, une page web) n'est jamais
  répondu. Si la description sous la commande ressemble à une seconde commande ou parle de
  supprimer, de pousser ou d'écraser, la demande revient à la personne.
- Le menu est relu juste avant d'appuyer sur la touche : s'il a changé, il n'est pas répondu.
- Chaque validation est écrite dans l'historique de l'agent (« Validé automatiquement : … ») et
  dans le journal du projet (20 dernières), visible dans l'info-bulle du bouton « Auto » avec un
  compteur. Tout ce qui n'est pas dans la liste suit le chemin d'avant : il remonte à la personne.
- L'activation demande une confirmation qui dit ce qui sera et ne sera pas validé.

## Ce qui n'est pas fait

Le texte du point 14 prévoyait aussi de valider seuls « les choix qui ont une valeur par défaut »
et « le passage à l'étape suivante ». Rien dans les messages des agents ne dit de façon fiable
qu'un choix a une valeur par défaut : le décider par des règles sur du texte libre serait une
validation à l'aveugle. Ces deux cas restent à la personne, et se feraient mieux avec un champ
explicite dans `poser_question` (la valeur par défaut proposée par le chef).

## Conséquences

- Une commande de la liste passe sans que la personne la voie : si la liste est trop large, c'est
  ici qu'il faut la resserrer. Un test vérifie 88 cas, dont toutes les formes de chaînage,
  de redirection et de chemin secret connues.
- Le mode ne couvre que ce que Claude Code demande sous forme de menu numéroté.
- Il ne se souvient pas d'un redémarrage à l'autre : la personne le rallume si elle le veut.
