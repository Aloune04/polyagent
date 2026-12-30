# Vision de Polyagent

[English](en/vision.md) · **Français**

> Diriger une équipe d'agents IA par le résultat vérifié, pas par le diff.

Cette page sert de filtre : toute nouvelle idée de fonction passe par les critères ci-dessous
avant d'entrer dans la [roadmap](roadmap.md). Le plan d'origine du prototype reste dans
[`plan-multi-ide-ia.md`](plan-multi-ide-ia.md).

## Pour qui

- D'abord pour une personne, sur sa machine, qui fait travailler plusieurs agents à la fois.
- Ensuite en open source, pour quiconque veut diriger des agents sans lire chaque ligne de code :
  développeur, chef de projet, designer, juriste.

## Ce qui distingue Polyagent

1. **Le résultat visible.** Le schéma d'architecture, le fichier et l'aperçu live sont reliés
   dans les deux sens : on voit ce qu'un agent a changé et où c'est.
2. **Une garantie.** L'aperçu ne montre que la dernière version qui compile. Les erreurs et les
   conflits repartent seuls vers l'agent.
3. **Des équipes métier.** Un développeur ne connaît pas forcément le métier du logiciel qu'il
   écrit. Polyagent lui adjoint des équipes métier (juridique, finances, design, marketing…)
   avec chef de projet, plan validé et compte rendu au directeur, pas seulement des agents côte
   à côte.
4. **Comprendre après coup.** Le rejeu étape par étape de chaque agent, schéma et aperçu compris.
5. **Les mains libres.** Des commandes vocales qui agissent, avec confirmation des actions
   risquées.

## Des équipes métier surveillées, et de plus en plus fortes

Un agent métier n'est pas un expert métier : il connaît les règles générales, pas celles du
projet, et peut se tromper avec assurance. La surveillance est ce qui le rend utile.

- **Les agents proposent, les sources justifient, la personne tranche.** Une décision métier cite
  d'où elle vient : texte de loi, document du client, ou décision de la personne. Sans source,
  elle reste « à valider ».
- **Le métier écrit les critères d'acceptation.** Pour chaque tâche, l'équipe métier dit ce qui
  doit être vrai à la fin ; les développeurs codent, le build et les tests le vérifient.
- **Un référentiel métier par projet** : glossaire, règles, exceptions, décisions prises. Écrit
  par les équipes métier, lu par les développeurs, corrigé par la personne.
- **Un seul interlocuteur** : le directeur présente à la personne les règles à valider et les
  désaccords ; la vue « Métier » ne montre que les règles actées.
- **Progresser par les corrections.** Chaque correction de la personne alimente la fiche de rôle
  par les coachs de compétences, et le banc d'essai vérifie que l'équipe fait mieux ensuite.

## Principes

- **Local.** Rien ne sort de la machine : pas de compte Polyagent, pas de relais cloud, pas de
  télémétrie. Les identifiants des services (GitHub, Jira…) restent sur la machine.
- **Sûr par défaut.** Un agent n'a pas l'accès complet sans qu'on le lui donne.
- **Simple.** Des choix par défaut sensés plutôt que des pages de réglages.
- **Vérifié.** Rien n'est fusionné sans build réussi et sans validation de la personne.

## Critères de tri d'une nouvelle fonction

Une fonction entre dans la roadmap si elle répond oui aux quatre questions :

1. Renforce-t-elle le pilotage par le résultat visible et vérifié ?
2. Reste-t-elle locale, sans compte ni service tiers obligatoire ?
3. Évite-t-elle d'ouvrir un risque de sécurité, ou le traite-t-elle ?
4. Évite-t-elle d'ajouter des réglages, ou se cache-t-elle derrière un bon choix par défaut ?

Et une cinquième pour l'ordre : **est-ce que l'usage réel la réclame ?** Une gêne rencontrée en
utilisant Polyagent passe avant une fonction vue ailleurs.

## Ce que Polyagent n'est pas

- **Pas un clone d'Orca.** [Orca](https://github.com/stablyai/orca) lance beaucoup d'agents,
  partout (mobile, SSH, cloud), avec beaucoup d'intégrations. Polyagent ne court pas après sa
  liste de fonctions : il en reprend celles qui passent les critères, et se concentre sur la
  maîtrise du résultat.
- **Pas un service en ligne.** L'accès depuis un téléphone passe par le réseau local ou un
  tunnel à soi, pas par un relais tiers.
- **Pas un outil d'équipe** pour l'instant : une personne par instance.

## Priorités (novembre 2026)

1. **Stabiliser** : Windows, hooks de statut des agents, script de setup du worktree, bac à sable
   des agents.
2. **Gestion de projet agile** : un tableau (backlog, kanban, sprints) relié au plan validé et
   au chef de projet, local d'abord, puis branché sur Jira (Cloud et Server / Data Center). Une
   carte porte les critères d'acceptation écrits par le métier, et n'arrive dans « terminé »
   qu'avec un build vert.
3. **Équipes métier** : sources obligatoires, référentiel métier par projet, surveillance par
   équipe.
4. **À côté, car petits** : mobile en PWA avec notifications, thèmes.
5. **Le reste attend** que l'usage le réclame.

Point au 17 novembre 2026 : les priorités 1 à 4 sont faites (ADR 0048 à 0054),
sauf le bac à sable des agents. Le détail est dans la [roadmap](roadmap.md).
