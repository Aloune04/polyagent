# 0046. Une question porte sa réponse par défaut, et se valide par lot

- Statut : acceptée, faite (proposition, page « À valider », lot avec récapitulatif, voix)
- Date : 2026-11-12
- Complète : ADR 0021 (demandes remontées au chef), ADR 0038 (mode auto)

## Contexte

L'ADR 0038 a écarté la validation automatique des « choix qui ont une valeur par défaut » : rien,
dans le texte libre d'un agent, ne dit de façon fiable qu'un choix en a une. Elle indiquait la
voie : un champ explicite dans `poser_question`. Les attentes d'une réponse restent le premier
poste de temps perdu (3 h 20 sur 6 h, relevé du 23 octobre).

## Décision

- `poser_question` reçoit deux champs facultatifs : `defaut` (un des choix proposés) et
  `raison` (une phrase). Le chef qui pose la question s'engage sur ce qu'il ferait.
- **Rien ne se valide seul.** La personne répond toujours ; le défaut rend sa réponse plus rapide,
  il ne la remplace pas.
- Une page **« À valider »** réunit les questions en attente de tous les projets, la plus ancienne
  en premier, chacune avec son défaut et sa raison. Un bouton accepte le défaut d'une question ;
  un autre accepte tous les défauts cochés, après un récapitulatif.
- Jamais de défaut, donc jamais de lot, pour ce qui reste à la personne par l'ADR 0025 : fusion
  dans `main`, push, dépense, données personnelles, suppression.
- Pendant qu'une question attend, le chef fait avancer ce qui n'en dépend pas (sa fiche de rôle le
  dit) au lieu d'arrêter le projet.
- À la voix : « accepte les propositions » lit le récapitulatif, puis demande confirmation
  (ADR 0009).

## Conséquences

- Dix questions se règlent en une lecture au lieu de dix allers-retours dans dix terminaux.
- Un défaut mal choisi accepté trop vite passe : le récapitulatif avant le lot est la seule
  barrière, et la mesure de l'ADR 0045 dira si les lots sont acceptés sans être lus.
- Les agents qui ne passent pas par `poser_question` (menus de Claude Code) ne changent pas : ils
  relèvent du mode auto ou de la personne.
