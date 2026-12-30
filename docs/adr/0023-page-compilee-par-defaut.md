# 0023. La page compilée par défaut avec `pnpm demarrer`

- Statut : acceptée
- Date : 2026-10-09

## Contexte

`pnpm demarrer` lançait `pnpm dev` : le serveur et, à côté, le serveur de développement Vite
du client. Vite garde en mémoire le graphe des modules, transforme chaque fichier à la demande
et surveille les sources : utile pour développer Polyagent, inutile pour s'en servir. Mesuré
sur le projet de démo, à vide : environ 1,07 Go pour l'ensemble, et une page qui met de 450 à
1 350 ms à s'ouvrir.

## Décision

- Par défaut, `pnpm demarrer` construit la page (`vite build`) quand ses sources sont plus
  récentes que la dernière construction, puis lance le serveur seul, qui la sert lui-même
  (`MULTI_IDE_CLIENT_DIR`). Les fichiers de `assets/`, dont le nom change avec le contenu,
  sont gardés en cache par le navigateur ; les autres adresses de page renvoient
  `index.html`.
- `pnpm demarrer --dev` garde l'ancien fonctionnement (Vite, rechargement à chaud), pour qui
  modifie Polyagent. `pnpm dev` ne change pas.
- `E2E_COMPILE=1 pnpm test:e2e` passe les tests navigateur sur la page compilée.

## Conséquences

- Mesuré dans les mêmes conditions : environ 0,53 Go au lieu de 1,07 Go, et une page qui
  s'ouvre en 160 à 220 ms. Le serveur, les terminaux et les agents ne changent pas.
- Le premier lancement après une mise à jour prend une dizaine de secondes de plus, le temps
  de construire la page (« préparation de la page… »). Les suivants démarrent en 1 à 2 s.
- Une modification du client n'apparaît qu'au lancement suivant de `pnpm demarrer` (ou
  tout de suite avec `--dev`).
