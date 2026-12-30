# 0097. Une limite de jetons ou de durée pour l'autonomie

- Statut : acceptée
- Date : 2026-12-24
- Complète les ADR 0085, 0089 et 0096.

## Contexte

Le seul plafond de l'autonomie était le budget du jour, réglé ailleurs et commun à tous les projets. La
personne veut dire, au moment de lancer, jusqu'où le directeur peut aller sans elle.

## Décision

- La fenêtre « Autonomie » a une liste **« Limite »** : sans limite (par défaut), 500 000, 1 ou
  5 millions de jetons, 1, 4 ou 8 heures, ou « Libre… » avec un nombre et son unité.
- Les jetons sont ceux dépensés **par les agents du projet depuis l'activation**, pondérés comme dans
  Réglages > Coûts. Un agent supprimé compte encore. Le directeur, commun à tous les projets, ne compte
  pas.
- Limite atteinte : l'autonomie s'arrête comme avec les autres arrêts, et le directeur résume.
- Le budget du jour reste, en plus. Les explications de la fenêtre tiennent en quatre phrases.

## Conséquences

- Seul Claude Code a ses jetons mesurés : avec d'autres IA, il faut une limite en heures.
- La limite est vérifiée à intervalles réguliers et à chaque décision : elle peut être un peu dépassée.
  Les agents finissent aussi leur tour en cours.
- Elle n'est pas gardée : une nouvelle activation repart sans limite, et de zéro.
