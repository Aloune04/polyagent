# 0089. Autonomie : le directeur crée ses propres cartes

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0085 (autonomie sur les cartes en place), 0050 (tableau), 0057 (brouillon de cartes)

## Contexte

Avec l'ADR 0085, le directeur mène seul les cartes en place, mais s'arrête quand il en manque une. La
personne veut pouvoir lui confier un but et le laisser découper le travail. Le risque : un directeur
qui se donne du travail sans fin, dépense les jetons, et juge lui-même son résultat.

## Décision

Un second niveau, au choix dans la fenêtre « Autonomie », éteint par défaut et au redémarrage. La
personne donne **un but et au moins un critère de fin** (« c'est fini quand… ») ; le tableau peut être
vide. Le directeur crée ses cartes avec `creer_cartes_autonomie` et demande au chef de projet de les
suivre. Le serveur fait respecter ces règles :

- **Un critère de fin par carte**, et des critères d'acceptation ; sinon tout l'envoi est refusé.
- **Dix cartes ouvertes au plus** (ni terminées ni à valider), celles de la personne comprises : on
  finit avant d'ajouter.
- **Une marque** « créée par le directeur » sur la carte, avec « Retirer » (l'abandon de l'ADR 0050).
  Une carte retirée ne peut pas être recréée sous le même titre.
- **Celui qui crée ne valide pas** : aucun outil du directeur ne coche un critère, et ses critères ne
  peuvent pas porter une vérification automatique. La personne constate la fin.
- **Sujets réservés** (liste de l'ADR 0085, cherchée dans le titre, la description et les critères) :
  la carte n'est pas créée, elle est ajoutée au brouillon au-dessus du tableau. Un autre découpage
  proposé ne l'efface pas.
- Seul le directeur crée : le chef de projet et les agents restent refusés. Fusions et pushs restent
  à la personne.

**Arrêts**, en plus de ceux de l'ADR 0085 (budget du jour, même question, « Reprendre la main ») :

- toutes les cartes sont faites ou à valider **et** chaque critère de fin a au moins une carte. Une
  carte en brouillon compte pour son critère : la suite dépend de la personne ;
- **deux vagues de suite sans aucune carte qui avance**. Une vague : les cartes créées dans les dix
  minutes qui suivent la première. Une carte avance quand elle atteint, pour la première fois, une
  colonne plus loin que « À faire » ; un aller-retour ne compte pas. Quand le directeur demande une
  troisième vague alors que rien n'a avancé depuis le début de l'avant-dernière, elle est refusée et
  l'autonomie s'arrête.

## Conséquences

- Les jetons partent plus vite : la fenêtre le dit et conseille un budget du jour.
- Un tableau qui a déjà dix cartes ouvertes n'en reçoit aucune avant d'avancer.
- La règle des vagues ne se vérifie qu'à une nouvelle demande : dix cartes bloquées ne l'arrêtent
  pas, elles empêchent d'en ajouter, et le projet est signalé à l'arrêt (ADR 0030).
- « Chaque critère a une carte » ne dit pas que le but est atteint : c'est à la personne d'en juger.
  Pour repartir avec des critères déjà tous servis, elle doit les changer.
- Les sujets réservés sont reconnus à leurs mots, avec les limites de l'ADR 0085. Une question du
  chef de projet qui parle d'ajouter une carte remonte toujours à la personne.
- Le but n'est pas gardé après un redémarrage ; la marque et le critère de fin des cartes le sont.
