# 0010. Serveur local uniquement, sur `127.0.0.1`

- Statut : acceptée
- Date : 2026-10-07 (phase 1)
- Modifiée par : ADR 0034 (ouverture au Wi-Fi pour les appareils appairés), ADR 0035 (Docker)

## Contexte

Chaque terminal est un vrai shell avec les droits de l'utilisateur qui lance le serveur. Le
prototype n'a ni comptes ni authentification.

## Décision

Le serveur n'écoute que sur `127.0.0.1`. La variable `HOST` permet de changer, aux risques de
l'utilisateur. Le jeton git n'est jamais écrit dans la config git ni renvoyé au navigateur.

## Conséquences

- Personne d'autre sur le réseau ne peut ouvrir un shell sur la machine.
- On ne peut pas encore suivre le travail depuis un téléphone ou un autre ordinateur :
  l'accès multi-appareils demande d'abord une authentification et HTTPS (voir la roadmap).
