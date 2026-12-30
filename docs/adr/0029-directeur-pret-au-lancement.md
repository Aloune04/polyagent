# 0029. Le directeur prêt dès le lancement

- Statut : acceptée
- Date : 2026-10-10

## Contexte

Au lancement, l'onglet Direction revenait (ADR-0027) mais le terminal du directeur restait
parfois au shell, sans IA : il fallait taper `claude` à la main. Deux causes possibles, toutes
deux silencieuses jusque-là :

- tous les terminaux de tous les onglets démarrent en même temps, avec un build par agent.
  Sous Windows, PowerShell peut mettre plus de 15 secondes à afficher son invite : la commande
  était alors tapée quand même, et PowerShell jette ce qu'on tape pendant qu'il se charge ;
- Polyagent voit une conversation de Claude Code dans le dossier de l'agent, mais
  `claude --continue` ne la retrouve pas : il écrit « No conversation found to continue » et
  rend la main au shell.

Et sans directeur créé une première fois, rien ne le créait au lancement : il fallait ouvrir
l'onglet Direction et cliquer sur « Directeur ».

## Décision

- Relance de l'IA après un redémarrage (ADR-0020) : la commande attend l'invite du shell
  jusqu'à 60 secondes, puis Polyagent vérifie qu'un programme tourne dans le terminal.
  - Rien ne s'est passé (commande jetée) : elle est tapée à nouveau, trois fois au plus, jamais
    dans un programme qui tourne déjà.
  - `claude --continue` s'arrête aussitôt : Claude Code repart sur une conversation neuve, qui
    reçoit son rôle et sa tâche comme un nouvel agent (« Conversation introuvable : IA neuve »
    dans l'historique).
  - L'IA ne démarre toujours pas : l'agent affiche « … n'a pas démarré » et quoi vérifier, au
    lieu d'un terminal muet.
- `pnpm demarrer` rend le directeur prêt : il ouvre l'onglet Direction en arrière-plan s'il ne
  l'est pas, et crée le directeur s'il n'y en a pas (`POST /api/direction/directeur`).
  `--sans-directeur` saute cette étape.

## Conséquences

- Au lancement, le directeur répond sans clic ni commande tapée à la main, comme le chef de
  projet.
- Un directeur créé au lancement coûte des jetons (Opus) dès son premier point sur les projets ;
  `--sans-directeur` l'évite.
- Une IA relancée dont la conversation a été perdue repart de zéro, avec sa fiche de rôle et sa
  tâche, sans le fil de ses échanges précédents.
