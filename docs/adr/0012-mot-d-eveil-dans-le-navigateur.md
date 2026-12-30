# 0012. Mot d'éveil « Dis Polyagent » par la reconnaissance du navigateur

- Statut : acceptée
- Date : 2026-10-08

## Contexte

Maintenir le bouton « Maintenir pour parler » rate souvent, surtout sur téléphone : le doigt
glisse, la phrase part coupée, et il faut recommencer. On veut pouvoir parler à l'IDE sans
tenir de bouton, comme avec « Dis Siri ».

Un vrai mot d'éveil s'entend en local, sur l'ordinateur, par un petit modèle dédié (Porcupine,
openWakeWord…). Ces moteurs demandent un modèle entraîné pour le mot choisi, une licence ou un
service de plus, et du code natif ou WebAssembly dans le client.

## Décision

Trois façons de parler, sans moteur de plus :

1. Toucher « Parler » une fois : l'IDE écoute et envoie la phrase après 1,3 s de silence.
   Maintenir le bouton marche toujours (relâcher envoie).
2. Maintenir la barre d'espace, partout où l'on n'est pas en train d'écrire (champ de texte,
   terminal, éditeur, fenêtre ouverte).
3. Case « Dis Polyagent », désactivée par défaut : la reconnaissance du navigateur (Web Speech,
   `continuous`) écoute en permanence et relance seule quand le navigateur l'arrête. Seule la
   phrase qui suit « Polyagent » est envoyée ; le mot d'éveil est cherché sous les formes que
   la reconnaissance française écrit (« poly agent », « Polly agent », « Pauli agent »…). Après
   « Tu confirmes ? », un « oui » court suffit, sans le mot d'éveil.

## Conséquences

- Pas de dépendance ni de service de plus ; les trois façons marchent dans Chrome et Edge.
- Avec « Dis Polyagent » activé, Chrome envoie le son du micro à son service de reconnaissance
  tant que la case est cochée, pas seulement après le mot d'éveil. C'est pour cela que la case
  est désactivée par défaut, et le point rouge sur le bouton « Voix » rappelle qu'elle est
  active.
- L'IDE peut entendre sa propre voix : pendant la lecture d'une réponse et 1,5 s après, seules
  les phrases avec le mot d'éveil comptent, et un « oui » attendu ne peut pas dépasser quatre
  mots.
- Sur Android, chaque relance de la reconnaissance peut faire un bip : sur téléphone, le toucher
  unique est plus confortable que l'écoute permanente.
- Un moteur local (et Whisper, voir la roadmap) reste possible plus tard si l'écoute
  permanente par le navigateur gêne.
