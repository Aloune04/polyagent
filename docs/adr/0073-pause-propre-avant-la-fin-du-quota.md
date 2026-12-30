# 0073. Pause propre avant la fin du quota, quand aucune autre IA n'est libre

- Statut : acceptée
- Date : 2026-12-22
- Complète : ADR 0068 (basculer d'IA sans rien perdre), ADR 0069 (IA ajoutées par la personne)

## Contexte

Polyagent lit déjà le quota d'abonnement de Claude Code (barre d'état) et de Codex (compteurs
des sessions locales). À 90 %, le nouveau travail part sur une autre IA ; à 100 %, l'agent
bascule, et sans autre IA il attend le retour du quota. Mais quand la dernière IA disponible
arrive au bout, les agents sont coupés en plein tour, sans passation : le 22 déc sur
un vrai projet, plus de jetons Claude, le serveur et toute l'équipe se sont arrêtés au milieu
de leur travail, et la reprise a dû reconstituer qui en était où.

## Décision

- Au-delà d'un seuil (90 % par défaut, réglable de 50 à 99 % dans Réglages > Projet), si
  aucune autre IA ne peut prendre le relais (ni autre abonnement sous son seuil, ni clé, ni IA
  locale, en respectant les IA permises du projet et du rôle), chaque agent de cette IA reçoit :
  « termine seulement ce que tu fais en ce moment, écris ta passation avec l'outil noter, puis
  arrête-toi ».
- Une demi-minute de calme après ce message, l'agent est mis en veille (ADR-0031) : terminal
  libéré, branche, fichiers et conversation gardés.
- La personne est prévenue une fois par IA (annonce, voix et page).
- Pendant la pause, un message pour l'agent est gardé et ne le réveille pas.
- Une minute après l'heure de retour du quota, Polyagent réveille l'agent, lui dit de reprendre
  depuis sa passation, puis lui remet les messages gardés.
- La vérification tourne chaque minute, pour tous les agents du projet, chefs compris.

## Conséquences

- Un agent en attente d'une réponse (question, menu) n'est pas mis en pause : il ne dépense rien.
- Une IA qui n'affiche pas son quota (autre que Claude Code et Codex) n'est pas suivie : elle
  garde le comportement de l'ADR 0068, coupure à 100 % puis attente.
- Le seuil sert aussi au choix de l'IA d'une nouvelle tâche (avant, 90 % fixe).
- Une pause n'est pas gardée après un redémarrage du serveur : les agents restent en veille, et la
  prochaine lecture du quota la refait si besoin.
