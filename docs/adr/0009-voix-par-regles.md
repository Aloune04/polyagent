# 0009. Commandes vocales interprétées par des règles, avec confirmation

- Statut : acceptée
- Date : 2026-10-08 (phase 8)

## Contexte

La voix doit permettre de demander un état, de créer un agent, de fusionner ou de centrer le
schéma sur un nœud. La reconnaissance du français et des noms techniques est imparfaite, et
une fusion ou une suppression mal comprise est difficile à défaire.

## Décision

- Reconnaissance par le navigateur (Web Speech API, `fr-FR`), en push-to-talk, avec la
  transcription affichée en direct.
- Interprétation côté serveur par des règles simples en français (`packages/server/src/voice.ts`,
  `POST /api/voice`), qui appellent l'orchestrateur.
- Fusion, push, annulation et suppression : l'assistant reformule et attend « oui » ou « non »,
  60 s au plus. Un numéro d'agent inexistant est refusé plutôt que remplacé par un autre agent.

## Conséquences

- Rapide, gratuit, hors ligne pour l'interprétation, et testable.
- Les phrases trop libres ne sont pas comprises : un modèle d'IA pourra prendre le relais
  (voir la roadmap), avec la même confirmation.
- Pas de reconnaissance dans Firefox ; la commande écrite reste possible partout.
