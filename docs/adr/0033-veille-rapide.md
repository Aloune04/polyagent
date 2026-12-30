# 0033. Un agent au repos ferme son terminal au bout de 2 minutes

- Statut : acceptée
- Date : 2026-10-15
- Modifiée par : ADR 0041 (une commande en cours garde l'agent éveillé)

## Contexte

Avec la veille de l'ADR-0031, un agent au repos ne libérait son terminal qu'à la limite, ou
après 10 minutes dans un onglet en arrière-plan. Dans l'onglet devant, tous les agents gardaient
leur IA (300 à 500 Mo chacun) même sans rien faire : la machine saturait.

## Décision

- Tout agent au repos depuis `SLEEP_MS` (2 minutes par défaut) se met en veille, dans tous les
  onglets. Jamais un chef de projet, le directeur, ni un agent qui travaille, démarre, attend
  une réponse ou fusionne (inchangé).
- Le directeur peut réveiller un agent avec l'outil `reveiller_agent` (`POST /agents/:id/reveil`) :
  terminal rouvert, IA relancée sur sa conversation. Écrire à un agent le réveille toujours.
- Au plus 2 agents se réveillent à la fois, tous projets confondus : les autres attendent leur
  tour, dans l'ordre. Chaque réveil recharge toute une conversation, ce qui saturait la machine.
- Les rôles de surveillance (directeur financier, responsable des compétences) se réveillent
  sur événement seulement, avec une conversation neuve (`reveil: neuf`) : ils n'ont besoin que
  de l'état courant, et relire une longue conversation coûte cher. Le responsable des
  compétences passe de Opus à Sonnet.
- La limite de terminaux reste réglable ; la personne la ramène à 12 (Réglages > Projet).

## Conséquences

- La mémoire suit les agents qui travaillent vraiment.
- Un agent qui reprend après une pause met quelques secondes à recharger sa conversation.
