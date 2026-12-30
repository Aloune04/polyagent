# 0032. Refuser les requêtes des autres sites

- Statut : acceptée
- Date : 2026-10-10

## Contexte

Le serveur n'écoute que sur `127.0.0.1` (ADR-0010) et n'a pas de comptes. Mais le navigateur de
la personne, lui, peut joindre `127.0.0.1` depuis n'importe quel site ouvert dans un autre
onglet. Le serveur ne vérifiait ni l'origine des requêtes ni le type de leur corps : un site
pouvait envoyer un POST en `text/plain` (que le navigateur envoie sans demander) avec un corps
JSON, et ouvrir ainsi un terminal, créer un agent avec une commande de son choix ou écrire à
un agent. Vérifié par un test : `POST /api/terminals` avec `Origin: https://…` répondait 201.
Un site dont le nom pointe vers `127.0.0.1` (rebinding DNS) pouvait aussi lire les réponses.

## Décision

Avant tout traitement (`packages/server/src/origin.ts`, requêtes HTTP et WebSocket) :

- L'en-tête `Host` doit désigner la machine : `localhost`, `127.0.0.1`, `[::1]`, ou l'adresse
  donnée par `HOST`. Avec `HOST=0.0.0.0` (réseau ouvert exprès, aux risques de la personne),
  tout nom est accepté. Sinon : 403.
- Une requête qui agit (tout sauf GET et HEAD) et toute connexion WebSocket doivent venir
  d'une page de la même adresse (`Origin` égale à `Host`), ou d'aucune page (pas d'`Origin` :
  outils MCP des chefs, `pnpm demarrer`, scripts, tests). `Origin: null` (cadre en bac à sable,
  fichier local), un autre site ou un autre port de la machine, comme le serveur d'aperçu d'un
  agent, sont refusés.
- `/live/` reste ouvert : l'application de l'agent y tourne en bac à sable (`Origin: null`) et
  ses requêtes vont au serveur Vite de l'agent, jamais à l'API de Polyagent.
- Le proxy du client de développement (`pnpm dev`, `--dev`) garde l'adresse de la page
  (`changeOrigin: false`), pour que l'origine et l'adresse concordent.

## Conséquences

- Un site ouvert dans le même navigateur ne peut plus rien déclencher dans Polyagent ni lire
  son état.
- Les GET restent permis sans vérifier l'origine : le navigateur empêche déjà un autre site de
  lire leurs réponses, et les GET de l'API servent à lire.
- Un outil qui appelle l'API avec un en-tête `Origin` d'une autre adresse est refusé ; les
  outils de Polyagent n'en envoient pas.
- Une page ouverte à `/live/<agent>/` dans un onglet partage l'adresse de Polyagent : le code
  écrit par un agent y est de même origine. Les aperçus servis par les ports des agents
  (« Ouvrir dans un onglet ») sont, eux, refusés. Le bac à sable des agents reste à faire.
