# 0077. Lancer l’étude à la fin des choix du projet

- Statut : acceptée
- Date : 2026-12-23
- Complète l’ADR 0076 : l’étude part à la dernière étape, et les choix ne sont plus à refaire.

## Contexte

Essai réel : « Oui, étudier mon idée d’abord » quittait l’assistant à la deuxième étape sur cinq. Le
suivi, les équipes et l’IA restaient à choisir plus tard, sans que ce soit dit.

## Décision

- La réponse « Oui » n’interrompt plus l’assistant. La personne choisit le suivi, les équipes et
  l’IA, puis le récapitulatif propose « Lancer l’étude » et dit qu’aucun projet n’est encore créé.
- Ces choix sont gardés avec l’idée (`plan`, dans `idees.json`), donc retrouvés depuis le téléphone.
- « Lancer le projet » sur une idée étudiée ouvre directement le récapitulatif rempli. « Précédent »
  permet de changer un choix que l’étude remet en cause.
- Une IA choisie qui n’est plus disponible repasse en automatique.

## Conséquences

- Le serveur vérifie la forme des choix quand il les garde, et leur validité à la création.
- Relancer une étude depuis le tableau blanc garde les choix déjà faits.
