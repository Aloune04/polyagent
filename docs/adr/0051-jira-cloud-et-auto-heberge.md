# 0051. Jira, Cloud et auto-hébergé, branché sur le tableau

- Statut : acceptée, sauf le chiffrement du jeton par le trousseau du système : le jeton est gardé
  comme celui de GitHub (pas d'accès simple au trousseau depuis Node sans dépendance native).
  Écart validé par la personne : un ticket terminé dans Jira va dans Terminé sans fusion de
  Polyagent, car Jira reste la source des tickets.
- Date : 2026-11-14
- Complète : ADR 0016 (réglages dans l'IDE), ADR 0050 (tableau agile)

## Contexte

Beaucoup de projets ont déjà leurs tickets dans Jira. Le tableau de Polyagent (ADR 0050) ne doit
pas obliger à les recopier. Jira existe sous deux formes, qu'il faut prendre toutes les deux :

|                     | Jira Cloud                    | Jira Server / Data Center                                                           |
| ------------------- | ----------------------------- | ----------------------------------------------------------------------------------- |
| Authentification    | e-mail et jeton d'API (Basic) | jeton d'accès personnel (Bearer, Jira 8.14 et plus), ou identifiant et mot de passe |
| API des tickets     | REST v3                       | REST v2                                                                             |
| Texte riche         | ADF (JSON)                    | wiki markup                                                                         |
| Tableaux et sprints | `/rest/agile/1.0`             | `/rest/agile/1.0`                                                                   |

## Décision

- **Une seule interface** côté Polyagent, deux implémentations (Cloud, Server). Le tableau, le
  chef de projet et les agents ne voient que l'interface.
- **Détection automatique** : la personne donne l'adresse du site et son jeton ; Polyagent lit
  `/rest/api/2/serverInfo` (`deploymentType`) et choisit l'implémentation.
- **Le texte** passe en Markdown dans Polyagent : ADF ↔ Markdown pour Cloud, wiki markup ↔
  Markdown pour Server.
- **Un projet Polyagent suit un projet Jira** (et, s'il y en a, un tableau Jira et ses sprints).
  Les tickets deviennent des cartes, avec leur clé (`PROJ-123`) ; Jira reste la source des
  tickets.
- **Les colonnes** se relient aux statuts Jira par leur catégorie (`new`, `indeterminate`,
  `done`), que la personne ajuste une fois par projet, car chaque workflow Jira est différent.
- **Critères d'acceptation** : lus dans un champ personnalisé si la personne en désigne un, sinon
  dans une section « Critères d'acceptation » de la description.
- **Ce que Polyagent écrit dans Jira** : la transition de statut, et un commentaire de fin (build
  vert, branche, capture de l'aperçu, critères cochés). Par défaut, il **propose** ces écritures et
  la personne confirme ; elle peut les rendre automatiques dans Réglages > Jira. Polyagent ne
  supprime jamais un ticket.
- **Pas de webhook** : Polyagent n'écoute que sur la machine (ADR 0010), Jira ne peut pas le
  joindre. Il relit le projet Jira à l'ouverture, puis toutes les 2 minutes, en respectant
  `Retry-After`.
- **Le jeton** est gardé avec les réglages locaux, comme le jeton GitHub (ADR 0016), chiffré par
  le trousseau du système quand il existe. **Les agents ne le voient jamais** : ils passent par
  les outils du tableau, pas par Jira directement.
- **Tests** : un faux serveur Jira qui rejoue de vraies réponses enregistrées, pour Cloud et pour
  Server. Pas de vrai Jira dans l'intégration continue.

## Conséquences

- Les tickets d'une équipe arrivent dans Polyagent sans recopie, et repartent avec la preuve du
  résultat.
- Le chiffrement par le trousseau du système est nouveau dans Polyagent : il profitera aussi aux
  jetons GitHub et OpenLegi.
- Deux conversions de texte à maintenir ; une mise en forme Jira peu courante peut se perdre au
  passage.
- Jusqu'à 2 minutes de décalage entre Jira et le tableau.
