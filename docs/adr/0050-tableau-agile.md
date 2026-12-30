# 0050. Un tableau agile relié au plan et aux agents

- Statut : acceptée
- Date : 2026-11-14
- Complète : ADR 0014 (rôles et chef de projet), ADR 0018 (plan validé), ADR 0040 (difficulté par
  tâche)

## Contexte

Le chef de projet propose un plan, la personne le valide, et le plan devient des agents (ADR
0018). Ce plan vit le temps d'un objectif : il n'y a pas de liste de ce qui reste à faire après,
pas de priorités entre les objectifs, et rien ne dit qu'une tâche « finie » fait ce qu'on
attendait d'elle.

La vision de Polyagent ([`vision.md`](../vision.md)) en fait une priorité : une gestion de projet
agile, locale d'abord, puis reliée à Jira (ADR 0051), où le métier écrit ce qui doit être vrai à
la fin (ADR 0052).

## Décision

- **Un tableau par projet**, en colonnes fixes : **Backlog**, **À faire**, **En cours**, **En
  revue**, **Terminé**. Une colonne de plus ou de moins se règle plus tard si l'usage le réclame.
- **Une carte** : titre, description, **critères d'acceptation** (une liste), équipe, priorité,
  difficulté (ADR 0040), et les agents qui y travaillent.
- **Sprints facultatifs** : un sprint a un objectif, une date de fin et des cartes. Sans sprint,
  « À faire » est simplement la file suivante. Pour une personne seule, c'est le cas par défaut.
- **Le plan validé naît d'une carte.** « Démarrer » une carte demande au chef de projet son plan
  pour elle ; le plan validé (ADR 0018) garde son rôle et ses étapes deviennent les agents,
  rattachés à la carte.
- **Les cartes avancent seules, sauf la dernière marche.**
  - En cours : dès qu'un agent de la carte travaille.
  - En revue : quand tous ses agents ont un build vert et des commits prêts.
  - **Terminé : seulement après la fusion, build vert, et tous les critères cochés.** Un critère
    se coche seul quand une vérification (ADR 0042) qui le porte passe ; sinon, c'est la personne
    qui le coche, après avoir vu l'aperçu.
  - La personne peut toujours déplacer une carte à la main, sauf vers « Terminé » sans fusion.
    Elle peut l'**abandonner**, ce qui la sort du tableau en gardant son historique.
- **Une carte mène à tout** : ses agents, leur aperçu, leur rejeu, et ses critères.
- **Stockage** : `tableau.json` dans le dossier d'état du projet, comme `plan.json` (ADR 0018),
  jamais dans le dépôt : les agents ne réécrivent pas le tableau en passant par leurs worktrees.
- **Outils du chef de projet** (serveur MCP `polyagent`) : lire le tableau, créer une carte,
  proposer des critères, démarrer une carte. Il ne coche pas de critère et ne termine rien.
- **Vue « Tableau »** à côté du schéma et du plan ; une colonne à la fois sur téléphone.

## Conséquences

- La personne voit ce qui reste à faire, dans quel ordre, et ce qui est vraiment fini.
- « Terminé » veut dire fusionné, compilé et conforme aux critères : la garantie de Polyagent
  s'étend du build au besoin.
- Le plan validé ne change pas de forme ; il gagne une carte d'origine.
- Un fichier d'état de plus par projet. Sans Jira, le tableau ne sort jamais de la machine.
