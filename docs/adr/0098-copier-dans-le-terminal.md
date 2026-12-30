# 0098. Sélectionner dans un terminal copie

- Statut : acceptée
- Date : 2026-12-24
- Complète l'ADR 0095.

## Contexte

Les IA en plein écran demandent la souris au terminal. Glisser pour sélectionner partait donc à l'IA, et
rien n'était sélectionné. Avec Maj, la sélection marchait, mais le premier mouvement de souris, transmis
à l'IA, l'effaçait. La personne retapait les commandes proposées par ses agents. De plus, une IA coupe
elle-même ses lignes : une longue commande se copiait en morceaux.

## Décision

- Le bouton gauche **sélectionne toujours**, même si l'IA demande la souris. La molette lui va encore.
- Relâcher le bouton **copie aussitôt** ; « Copié » s'affiche. Ctrl+C copie aussi.
- Les lignes coupées par l'IA sont **recollées** : une ligne continue la précédente si son premier mot
  n'y avait plus de place. Listes, tableaux, invites et lignes finies par `\` restent séparés. La marge
  de gauche est retirée.
- Coller sur le terminal remplit le bloc de discours, seul endroit où écrire.

## Conséquences

- Un clic ne va plus à l'IA : ses menus se répondent au clavier.
- Sélectionner remplace ce qui était dans le presse-papiers.
- Le recollage est une estimation : deux commandes dont la première remplit juste la ligne peuvent être
  réunies. Le guide dit de relire avant de lancer.
- Le programme ne peut pas écrire lui-même dans le presse-papiers (séquence OSC 52, ignorée) : la
  sortie d'un agent ne doit pas pouvoir y glisser une commande.
