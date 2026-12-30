# 0052. Des équipes métier surveillées, sourcées, et qui progressent

- Statut : acceptée. Les corrections gardées sans coach de compétences lui sont remises quand
  il arrive, une à chaque fois qu'il est au repos.
- Date : 2026-11-14
- Complète : ADR 0014 (rôles et chef de projet), ADR 0017 (équipes juridique et innovation),
  ADR 0025 (responsable des compétences et banc d'essai), ADR 0050 (tableau agile)

## Contexte

Un développeur ne connaît pas forcément le métier du logiciel qu'il écrit. Polyagent lui adjoint
des équipes métier : juridique, DPO, finances, design, marketing, innovation. C'est ce qui le
distingue le plus des autres outils d'agents ([`vision.md`](../vision.md)).

Mais un agent métier n'est pas un expert métier. Il connaît les règles générales, pas celles du
projet ni leurs exceptions, et peut se tromper avec assurance. En juridique ou en finance, une
erreur coûte cher. Aujourd'hui, ses décisions restent dans sa conversation : rien ne dit d'où
elles viennent, les développeurs ne les retrouvent pas, et une correction de la personne ne sert
qu'une fois.

## Décision

- **Un référentiel métier par projet**, dans le dépôt, sous `docs/metier/` :
  `glossaire.md`, `regles.md` et `decisions.md`. Il est versionné et relu comme le code : une
  équipe métier l'écrit dans son worktree, la fusion le publie.
- **Une décision a toujours une source.** Dans `decisions.md`, chaque décision suit la même
  forme, pour que Polyagent la lise :

  ```markdown
  ## D-012 Les factures sont numérotées sans trou

  - Équipe : juridique
  - Source : CGI, annexe II, art. 242 nonies A (Légifrance)
  - Statut : à valider
  ```

  Source possible : un texte (cité par ses outils, OpenLegi pour le juridique), un document du
  client, ou « décision de la personne ». **Sans source, le statut reste « à valider »**, et la
  décision ne peut pas devenir un critère d'acceptation.

- **Le métier écrit les critères d'acceptation** des cartes du tableau (ADR 0050), à partir des
  décisions validées. Les développeurs codent, les vérifications contrôlent.
- **Les fiches de rôle changent** :
  - rôles métier : citer une source pour chaque décision et l'écrire dans le référentiel ;
  - rôles de développement : lire `docs/metier/` avant de coder, et signaler une contradiction
    avec une règle par une question à leur chef (ADR 0021), marquée **désaccord**, au lieu de
    trancher seuls.
- **Une surveillance par équipe**, dans l'onglet du projet : décisions prises, décisions sans
  source, désaccords ouverts, questions en attente. La personne tranche un désaccord ; sa réponse
  devient une décision de source « décision de la personne ».
- **Progresser par les corrections.** Quand la personne corrige ou refuse une décision métier, la
  correction est donnée au coach de compétences de l'équipe (ADR 0025). Il propose une nouvelle
  version de la fiche ; le banc d'essai la compare à l'ancienne avant que la personne l'applique.

## Conséquences

- Une décision métier se retrouve, se discute et se justifie, même des mois plus tard.
- Les développeurs codent contre des règles écrites, pas contre la mémoire d'une conversation.
- La personne reste l'experte : les agents proposent, les sources justifient, elle tranche.
- Plus de texte à relire pour la personne au début ; la surveillance par équipe sert à le
  trier.
- Le format de `decisions.md` est une convention : une décision écrite autrement n'est pas
  comptée par la surveillance.
