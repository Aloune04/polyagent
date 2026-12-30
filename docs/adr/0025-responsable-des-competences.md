# 0025. Le responsable des compétences, les fiches versionnées et le banc d'essai

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Dans chaque projet, le coach de compétences (équipe recherche et innovation) relit les fiches
de rôle et le travail des agents, et propose de meilleures fiches dans le projet
(`.polyagent/roles/`, sur sa branche). Ce qu'il apprend reste dans ce projet : les fiches de
Polyagent, que tous les projets utilisent, ne progressent pas. La personne qui pilote veut que
les agents montent en compétence d'un projet à l'autre, avec zéro régression : une fiche ne
change que si elle fait au moins aussi bien, chaque version se garde, et on revient en arrière
d'un clic.

## Décision

- Les fiches de rôle de Polyagent sont versionnées dans le dossier de données
  (`competences/`) : chaque version (`fiches/<rôle>/<n>.md`), son histoire (`journal.json` :
  raison, auteur, statut proposée, en usage, retirée ou refusée, banc d'essai) et la version en
  usage (`actives/<rôle>.md`). La version 0 est la fiche livrée avec Polyagent. Les rôles se
  lisent dans cet ordre, le dernier gagnant : fiche livrée, version en usage, fiche du projet
  (`.polyagent/roles/`).
- Une nouvelle version garde les outils du rôle (`outils`) : une fiche rend un rôle meilleur
  dans son métier, jamais plus puissant. Elle remplace un rôle livré, n'en ajoute aucun.
- Le responsable des compétences (rôle `responsable-competences`, `outils: competences`,
  Claude Code, Opus) vit dans l'onglet Direction, à côté du directeur. Ses outils MCP :
  `projets`, `travail_coachs` (ce que chaque coach a changé sur sa branche : fiches, skills,
  `docs/innovation/`), `message_coach`, `message_chef`, `fiches`, `lire_fiche`,
  `proposer_fiche`, `taches_reference`, `lancer_banc`, `resultat_banc` et `noter_banc`. Il
  ne garde que ce qui vaut pour tous les projets, avec sa preuve.
- Banc d'essai : chaque rôle a 1 à 3 tâches de référence, avec leurs critères. Pour une
  version proposée, Polyagent crée dans un projet ouvert, pour chaque tâche, un agent avec la
  fiche en usage (A) et un avec la nouvelle (B), même tâche, même IA. Le responsable compare
  leur travail critère par critère et donne un verdict : meilleure, égale ou moins bonne (dans
  le doute, moins bonne). Le diff de chaque agent du banc est gardé avec la version, puis les
  agents quittent le projet.
- Seule la personne applique une version, sur la page Réglages > Compétences : avec un verdict
  meilleure ou égale, ou sans banc d'essai en le confirmant. Une version moins bonne ne
  s'applique pas. « Revenir à la précédente » remet la version en usage avant, « Revenir à
  celle-ci » n'importe quelle version déjà utilisée, version 0 comprise. Une fiche appliquée
  vaut pour les agents créés ensuite ; ceux en cours gardent la leur.
- Aucun outil MCP n'applique, ne refuse ni ne fait revenir une version. Seuls les agents de
  l'onglet Direction proposent, écrivent les tâches de référence, lancent un banc et le notent.

## Conséquences

- Les coachs de compétences restent la source : ils voient les problèmes dans leur projet ; le
  responsable en fait des versions pour tous, que la personne valide.
- Un banc d'essai coûte deux agents par tâche de référence, dans un vrai projet : il ne tourne
  que quand une fiche change, et ses agents apparaissent dans ce projet le temps de l'essai.
- Le verdict vient du responsable, qui a proposé la version : la personne voit ses détails et
  le travail gardé de A et B avant d'appliquer. Un juge distinct (le critique) reste possible.
- Après un redémarrage, un agent du banc en cours reprend avec la fiche en usage : relancer le
  banc.
- Les rôles des projets (`.polyagent/roles/`) ne sont pas versionnés ici : ils vivent dans le
  dépôt du projet, avec son historique git.
