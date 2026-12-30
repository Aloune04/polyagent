# 0034. Le téléphone sur le Wi-Fi de la maison, appairé par QR code

- Statut : acceptée
- Date : 2026-10-15

## Contexte

La personne veut suivre et piloter Polyagent depuis son téléphone. L'interface s'adapte déjà au
téléphone, mais le serveur n'écoute que sur `127.0.0.1` (ADR-0010) : le téléphone ne peut pas
le joindre. Le serveur donne de vrais terminaux et n'a pas de comptes ; l'ouvrir au réseau tel
quel (`HOST=0.0.0.0`) laissait n'importe quel appareil du Wi-Fi taper des commandes sur le PC.
C'est l'étape 2 du plan (`plan-suite-polyagent.md`) : le téléphone chez soi, avant l'accès de
partout (tunnel, comptes, HTTPS) et l'installeur.

## Décision

- `pnpm demarrer --reseau` fait écouter le serveur sur toutes les adresses du PC
  (`HOST=0.0.0.0`), avec la page compilée seulement (pas avec `--dev`).
- Une requête qui vient du PC lui-même (adresse de boucle locale) passe comme avant. Une
  requête qui vient du réseau doit porter le cookie d'un appareil appairé (`polyagent_appareil`,
  `HttpOnly`, `SameSite=Strict`, un an), HTTP comme WebSocket ; sinon 401 et une page qui
  explique comment appairer (`packages/server/src/network.ts`).
- Appairer : sur le PC, Réglages > Téléphone > « Ajouter un téléphone » affiche un QR code de
  l'adresse `http://<adresse du PC>:4000/appairer?code=…`. Le code est aléatoire (128 bits),
  valable 5 minutes, pour un seul appareil ; un nouveau code remplace l'ancien. Le téléphone
  ouvre la page, nomme l'appareil et envoie le formulaire (même contrôle d'origine que
  l'ADR-0032) ; il reçoit un jeton aléatoire de 256 bits dont seul le hachage SHA-256 est gardé,
  dans `<données>/appareils.json` (lisible par son seul propriétaire).
- Les appareils se gèrent depuis le PC seulement (liste, « Retirer » qui coupe l'accès tout de
  suite) : un téléphone perdu ne peut pas en ajouter un autre.
- Ouvert au réseau, le serveur ne répond plus à n'importe quel nom : seulement à `localhost` et
  aux adresses du PC (contre le rebinding DNS, ADR-0032), au lieu de tout accepter.
- La page devient installable sur l'écran d'accueil (manifeste, icône).

## Conséquences

- Le téléphone fait tout ce que fait le PC une fois appairé : n'appairer que ses appareils.
- La connexion n'est pas chiffrée (http) : à réserver au Wi-Fi de la maison. HTTPS vient avec
  l'accès de partout (étape 4). Sans connexion chiffrée, le navigateur du téléphone refuse le
  micro : la commande vocale ne marche pas encore sur le téléphone.
- Sous Windows, le pare-feu demande au premier lancement avec `--reseau` d'autoriser Node.js :
  accepter pour les réseaux privés seulement.
- `HOST=0.0.0.0` sans `pnpm demarrer` est désormais protégé de la même façon.
