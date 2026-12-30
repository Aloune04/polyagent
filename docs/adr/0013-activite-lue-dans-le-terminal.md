# 0013. Activité de l'IA lue dans la sortie de son terminal

- Statut : acceptée
- Date : 2026-10-08

## Contexte

La frise du haut montre d'un coup d'œil où en est chaque agent, avec un point rouge quand son
IA attend une réponse ou une autorisation. Il faut donc savoir, pour chaque agent, si son IA
travaille, attend ou se repose.

Chaque IA a sa façon de le dire : Claude Code a des hooks (`Notification`, `Stop`), Codex et
Gemini CLI d'autres mécanismes, Aider aucun. Brancher chaque outil demande une configuration
dans le dépôt ou chez l'utilisateur, différente pour chaque IA.

## Décision

L'IDE lit la sortie du terminal de l'agent, comme le ferait une personne qui le regarde :

- tant que le terminal écrit, l'IA travaille ;
- après 1,5 s de silence, elle attend une réponse si la fin de ce qu'elle a écrit est une
  question (`[y/n]`, `(o/n)`, un menu « 1. Yes » comme ceux de Claude Code, « Do you want… ? »,
  « Voulez-vous… ? », « Press Enter to continue »…), sinon elle se repose.

Les séquences d'échappement sont retirées avant la recherche, et seule la fin de la sortie (900
caractères) est examinée. La question trouvée s'affiche dans la bulle de la frise et dans la
réponse vocale « où en est l'agent 1 ? ».

## Conséquences

- Marche avec toutes les IA, sans rien installer ni configurer.
- C'est une heuristique : une IA qui pose sa question autrement reste grise ou bleue, et une
  sortie qui finit par une phrase interrogative peut passer au rouge à tort. Les motifs
  s'enrichissent au fil des cas rencontrés (`packages/server/src/activity.ts`).
- Le prompt du shell compte comme une activité brève : l'agent passe au bleu un instant au
  démarrage.
- Les hooks de Claude Code restent une piste pour un rouge exact avec cette IA, en plus de
  cette lecture.
