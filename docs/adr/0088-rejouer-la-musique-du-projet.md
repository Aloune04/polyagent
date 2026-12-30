# 0088. Rejouer la musique d’un projet

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0083 (musique d’ambiance), 0045 (journal du temps)

## Contexte

La musique d’ambiance se joue en direct et se perd. La personne veut réécouter celle d’un projet
entier, du début à la fin de sa construction. Or la suppression d’un agent efface son historique
d’étapes et sa branche, et une fusion en fast-forward ne garde pas son nom dans git.

## Décision

- Un bouton « note avec une flèche », à côté de la note de musique, rejoue la musique du projet
  affiché. Une petite fenêtre montre l’avancement, la date du travail entendu et qui joue, avec
  « Pause » et « Arrêter ». C’est un vrai bouton : souris, clavier et téléphone.
- `GET /api/project/partition` donne la partition, en lecture seule, du plus ancien au plus récent :
  les builds des agents qui ont changé un fichier ou échoué, avec leurs premières lignes ajoutées.
- À la suppression d’un agent, sa partition (60 étapes au plus) est gardée dans
  `state/partition.jsonl`, hors du dépôt.
- Les commits de la branche de base complètent ce qui manque : agents supprimés avant cette
  décision, projets sans build. Leur auteur est l’agent nommé par la fusion (`agent/<nom>`), sinon le
  seul dont la tâche fusionnée était en cours d’après le journal du temps, sinon l’auteur du commit.
  Un commit fait pendant le travail d’un agent, sur un fichier qu’il a modifié, n’est pas rejoué.
- Bornes : 180 étapes réparties sur tout le projet, chaque agent entendu au moins une fois, 3 lignes
  de 120 caractères par étape, 5 000 commits lus, 10 secondes par commande git. Les fichiers qui
  peuvent contenir des secrets (`SECRET_PATH`) et les fichiers générés ne sont jamais lus.
- La page répartit les étapes sur une à trois minutes, dans leur ordre : les heures sans travail ne
  s’entendent pas. Mêmes instruments, harmonie et volumes qu’en direct, trois instruments mélodiques
  au plus. La harpe ne salue un build réussi que toutes les quatre mesures, ou après un build rouge.
- La musique en direct se tait pendant la relecture, puis reprend si elle était allumée.

## Conséquences

- Un projet terminé garde sa musique, même sans agent. Un projet sans historique le dit.
- La musique n’est pas identique à celle du direct : les étapes sont échantillonnées.
- Des lignes de code des agents supprimés restent dans le dossier d’état, sur la machine.
- Un commit ancien peut manquer s’il touche le même fichier qu’un agent au travail au même moment.
- Le nom d’un agent supprimé avant cette décision n’est pas toujours retrouvé : l’auteur des
  commits joue alors à sa place.
