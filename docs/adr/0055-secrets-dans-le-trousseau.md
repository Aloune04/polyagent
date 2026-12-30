# 0055. Les jetons et clés dans le trousseau du système

- Statut : acceptée
- Date : 2026-11-18
- Complète : ADR 0016 (jeton GitHub réglé dans l'IDE), 0036, 0039, 0051

## Contexte

Les réglages gardaient en clair, dans `reglages.json`, le jeton GitHub, la clé OpenAI, le jeton
OpenLegi, le jeton Jira et les clés des fournisseurs de modèles. Le fichier n'est lisible que
par son propriétaire, mais une copie du dossier de données (sauvegarde, partage, disque prêté)
emporte tous ces secrets. La vision demande que les identifiants restent sur la machine.

## Décision

- **Le trousseau du système** garde les secrets : Gestionnaire d'identification sous Windows,
  Trousseau sous macOS, Secret Service sur un Linux de bureau. Bibliothèque `@napi-rs/keyring`
  (maintenue, binaires prêts, sans compilation).
- **Une entrée par secret**, service `Polyagent`, nom `<secret>@<empreinte du dossier de
données>` : deux installations, la démo et une vraie, ne partagent pas leurs jetons.
- **Le fichier ne garde plus que le reste** (site Jira, compte, projets, réglages). Les secrets
  déjà enregistrés y sont déplacés vers le trousseau au premier démarrage.
- **Repli** : là où le trousseau ne répond pas (Docker, Linux sans bureau, bibliothèque
  absente), les secrets restent dans le fichier, comme avant. `POLYAGENT_TROUSSEAU=non` force
  ce repli ; les tests de bout en bout l'utilisent pour ne jamais écrire dans le trousseau du PC.
- Rien ne change pour la page ni pour les agents : la page n'a jamais les jetons, les agents non
  plus.

## Conséquences

- Copier le dossier de données ne copie plus les secrets ; sur une autre machine, il faut les
  saisir à nouveau dans les Réglages.
- Une dépendance native de plus, chargée seulement à l'usage : sans elle, Polyagent démarre.
- Les entrées se voient et se suppriment dans le Gestionnaire d'identification de Windows
  (Informations d'identification Windows, « Polyagent »).
