# 0043. Un build rouge qui ne vient pas de l'agent n'est pas son problème

- Statut : acceptée (la réinstallation des dépendances est faite par l'ADR 0049)
- Date : 2026-11-12
- Complète : ADR 0002 (worktree par agent), ADR 0005 (erreurs renvoyées)

## Contexte

Toute erreur de build est renvoyée à l'agent, trois essais, puis escalade de modèle (ADR 0005).
Cela suppose que l'erreur vient de son travail.

Constaté sur un vrai projet (5 novembre 2026) : un développeur back a un build rouge
parce qu'une dépendance du front, `@rive-app/react-canvas`, manque dans son worktree. Les
`node_modules` sont partagés depuis le projet de base (ADR 0002). L'agent ne peut rien y faire,
les mêmes erreurs ne sont dites qu'une fois, et il reste bloqué sans que personne soit prévenu.

Un cas voisin était déjà traité : la même erreur chez plusieurs agents à la fois est dite au chef
de projet et pas aux agents (`tellSharedError`). Un agent seul avec l'erreur ne l'était pas.

## Décision

- **À qui est l'erreur.** Devant un build ou des tests rouges, Polyagent relève les fichiers que
  nomment les erreurs (`scope.ts`) et les compare aux fichiers que l'agent a modifiés, commités ou
  non. Si un seul est à lui, l'erreur est la sienne : rien ne change.
- **La preuve par la branche de base.** Une erreur dans un fichier que l'agent n'a pas touché
  peut quand même venir de lui : il change une fonction, ses appelants cassent ailleurs. Les
  fichiers ne suffisent donc pas. Polyagent construit alors la branche de base, sur une copie,
  comme un worktree d'agent. Le build de l'agent est **hors périmètre** seulement si la branche
  de base échoue elle aussi, de la même sorte (build ou tests), sur un fichier commun.
- **Hors périmètre** : l'erreur n'est pas tapée chez l'agent, ne compte pas dans ses essais et ne
  déclenche pas d'escalade de modèle. Elle est écrite dans son historique.
- **Qui est prévenu.** Le chef de projet, une fois par erreur de la branche de base, avec les
  erreurs ; le directeur s'il n'y a pas de chef de projet. L'agent porte « À valider par la
  personne », avec la raison.
- **Dans le doute, l'erreur reste à l'agent** : aucune erreur ne nomme de fichier, la branche de
  base se construit, ou le dossier du projet n'est pas sur la branche de base (ses fichiers ne
  sont alors pas ceux de la base).
- Le build de la branche de base est gardé 5 minutes par commit : au plus un build de plus par
  tranche de 5 minutes, et seulement quand un agent échoue sur des fichiers qui ne sont pas à lui.

## Ce qui n'est pas fait

- **Réinstaller les dépendances.** Fait depuis par l'ADR 0049 : quand le fichier de
  verrouillage change, les dépendances partagées sont réinstallées, renvois d'erreurs suspendus.
- **Surveiller la branche de base en continu.** Elle n'est construite que sur un doute. Une
  branche de base rouge alors qu'aucun agent n'échoue n'est annoncée à personne.

## Conséquences

- Un agent ne brûle plus ses essais ni un modèle plus cher sur une erreur qu'il ne peut pas
  corriger, et le chef de projet sait où corriger.
- Un build de plus, de temps en temps, sur la machine.
- Les fichiers sont reconnus dans le texte des erreurs : un outil qui écrit ses chemins autrement
  n'est pas reconnu, et l'erreur reste à l'agent.
