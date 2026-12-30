# 0042. Les vérifications d'un projet se déclarent, backend compris

- Statut : acceptée, faite (déclaration, exécution, mode auto, coche des critères du tableau)
- Date : 2026-11-12
- Complète : ADR 0003 (build sur copie), ADR 0005 (erreurs renvoyées), ADR 0011 (dépôt existant),
  ADR 0038 (mode auto)

## Contexte

Polyagent ne sait vérifier qu'une application web npm : `npm run build`, puis `npm test` pendant
2 minutes au plus (`DEFAULT_BUILD`, `DEFAULT_TESTS`). Dans un dépôt où le
backend Java porte l'essentiel des règles, un backend cassé ne se voit sur aucun badge (ADR 0011)
et l'agent n'en reçoit aucune erreur.

Le mode auto (ADR 0038) ne connaît lui aussi que `pnpm` et `npm` : chaque `mvn -B test` d'un
agent demande une autorisation à la personne. Or ces attentes ont coûté 3 h 20 sur 6 h de travail
(relevé du 23 octobre).

## Décision

- Un projet déclare ses **vérifications** : un nom, un dossier, une commande et ses arguments, une
  durée maximale, les fichiers qui la concernent (un motif, par exemple `backend/**`), et un poids,
  légère ou lourde.
- Elles se règlent dans Réglages > Projet et sont gardées **dans le dossier d'état de Polyagent,
  jamais dans le dépôt** : un agent qui pourrait modifier la liste ferait exécuter ce qu'il veut.
  À l'ouverture d'un projet, Polyagent en propose d'après ce qu'il trouve (un `pom.xml` :
  `mvn -B test` ; les scripts `test`, `lint`, `typecheck` d'un `package.json`) ; la personne
  confirme.
- `BuildRunner` lance une vérification légère après les modifications qui la concernent, sur une
  copie figée de son dossier (ADR 0003), sans shell (commande et arguments séparés), une à la fois
  par projet. Chaque vérification a son badge.
- Une vérification rouge suit le chemin des tests rouges de l'ADR 0005 : erreurs tapées chez
  l'agent, mêmes essais, même escalade de modèle. Elle ne bloque pas l'aperçu, qui ne dépend que
  du build du front.
- **Mode auto** : une commande demandée par un agent, égale mot pour mot à une vérification légère
  déclarée, rejoint la liste de l'ADR 0038. Le mode reste éteint par défaut.
- Une vérification **lourde** (tests d'intégration, conteneurs) ne tourne pas sur le poste par
  défaut : elle part en intégration continue (ADR 0044).

## Conséquences

- Un backend cassé se voit et se corrige par la même boucle que le front.
- Les autorisations répétées pour lancer les tests disparaissent, pour les seules commandes que la
  personne a déclarées.
- Un build Maven sur une copie a besoin du cache du poste (`~/.m2`) et prend plus de temps : le
  badge doit dire « vérification en cours ».
- La liste déclarée est une liste de commandes exécutées sans que la personne les revoie : elle
  se relit avec le même soin que celle du mode auto.
