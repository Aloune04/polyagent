# 0044. Les tests lourds tournent en intégration continue, et l'agent lit le résultat

- Statut : acceptée, faite (réglage, push des branches finies, lecture, badge, renvoi à l'agent,
  « prête à fusionner »)
- Date : 2026-11-12
- Complète : ADR 0006 (fusion), ADR 0011 (dépôt existant), ADR 0016 (jeton GitHub)

## Contexte

Certains tests ne tiennent pas sur le poste à côté des agents : les tests d'intégration
d'un vrai projet lancent des conteneurs PostgreSQL et saturent la mémoire, au point que le projet
les interdit aux agents. Ils ne tournent alors nulle part avant la fusion. Polyagent ne pousse pas
les branches des agents (ADR 0011) et ne lit pas l'intégration continue d'un projet. Et « prête à
fusionner » ne demande qu'un build vert (ADR 0006).

## Décision

- Par projet, un réglage **« Vérifier les branches en intégration continue »**, éteint par
  défaut. L'activer dit clairement que le code des branches d'agents part sur GitHub.
- Activé, Polyagent pousse la branche `agent/<nom>` quand l'agent a fini (build et vérifications
  légères verts, ADR 0042). Jamais `main` : le push de `main` reste une action de la personne.
- Polyagent lit ensuite les vérifications du commit par l'API GitHub, en interrogeant toutes les
  minutes tant qu'une vérification tourne. Pas de webhook : le serveur n'écoute que le poste
  (ADR 0010).
- Le résultat s'affiche en badge. Rouge, il est renvoyé à l'agent en une ligne (les vérifications
  en échec et leur lien), avec les essais et l'escalade de l'ADR 0005.
- **« Prête à fusionner »** demande alors : build vert, vérifications légères vertes, et
  intégration continue verte.

## Conséquences

- Les tests lourds tournent avant chaque fusion, sans mémoire prise sur le poste.
- Chaque tour coûte le délai et les minutes de l'intégration continue : un agent ne pousse pas à
  chaque modification, seulement quand il a fini.
- Le projet doit avoir un flux d'intégration continue ; sinon le réglage ne sert à rien et
  Polyagent le dit.
- Le jeton GitHub (ADR 0016) a besoin de lire les vérifications : droit à préciser dans l'aide.
- GitLab n'est pas couvert.
