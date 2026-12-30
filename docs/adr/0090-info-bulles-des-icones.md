# 0090. Une info-bulle commune à toutes les icônes

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0084 (interface en anglais)

## Contexte

Les icônes de l'en-tête et des fenêtres n'ont pas de texte. Certaines n'avaient que l'info-bulle du
navigateur, lente et peu lisible, d'autres (fermer, monter, étape suivante) n'en avaient aucune : il
fallait cliquer pour savoir à quoi elles servent.

## Décision

Un seul module (`lib/iconTips.ts`) écoute la page et affiche une info-bulle au survol (0,35 s) ou au
clavier pour tout bouton **sans texte**. Elle montre le nom du bouton (`aria-label`) et son
explication (`title`), déjà traduits par `t()` : elle est donc en français ou en anglais selon la
langue choisie, et une nouvelle icône a son info-bulle sans code en plus.

- Le `title` est retiré le temps de l'affichage, pour ne pas voir aussi celle du navigateur.
- Elle s'affiche au-dessus des fenêtres (`popover`), et se ferme au clic, à une touche, au défilement.
- Au doigt, rien ne s'affiche : il n'y a pas de survol.
- Les boutons qui ont un texte, et la barre des agents qui a la sienne, ne changent pas.

## Conséquences

- Une icône sans `aria-label` ni `title` n'a pas d'info-bulle : les deux passent par `t()`.
- Un bouton désactivé garde l'info-bulle du navigateur.
