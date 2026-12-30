# 0053. Le téléphone de partout : PWA, HTTPS par Tailscale, notifications minimales

- Statut : acceptée
- Date : 2026-11-17
- Complète : ADR 0032 (origine des requêtes), ADR 0034 (téléphone sur le Wi-Fi), ADR 0048 (état
  des agents par leurs hooks)

## Contexte

Le téléphone joint Polyagent sur le Wi-Fi de la maison, en `http://`, appairé par QR code (ADR
0034). Sans connexion chiffrée, le navigateur du téléphone refuse trois choses : installer
vraiment l'application (service worker), le micro (la voix), et les notifications. Et hors de
la maison, le téléphone ne joint rien.

Orca répond avec une application mobile et un relais dans son cloud, qui demande un compte.
Polyagent reste local, sans compte ni relais à lui ([`vision.md`](../vision.md)). Les choix de
la personne (17 novembre 2026) : le HTTPS par **Tailscale**, et des notifications au **contenu
minimal**.

## Décision

### HTTPS et accès de partout par Tailscale

- Tailscale relie le PC et le téléphone de la personne dans un réseau privé (son « tailnet »),
  en 4G comme en Wi-Fi, chiffré d'un appareil à l'autre. `tailscale serve` publie Polyagent dans
  ce réseau seulement, sur une adresse `https://<pc>.<tailnet>.ts.net` avec un certificat
  valide fourni par Tailscale. **Jamais Funnel** : Polyagent n'est jamais ouvert à Internet.
- Le serveur garde son écoute sur `127.0.0.1` (ADR 0010) : `tailscale serve` lui passe les
  requêtes en local. `--reseau` reste pour le Wi-Fi sans Tailscale.
- **Une requête qui arrive par le nom Tailscale est une requête du réseau**, même si elle vient de
  `127.0.0.1` : elle doit porter le cookie d'un appareil appairé (ADR 0034), sinon 401. Un autre
  appareil du tailnet n'a donc pas accès sans appairage. Le cookie devient `Secure` en HTTPS.
- Le nom Tailscale est lu dans `tailscale status --json` et ajouté aux noms acceptés (ADR
  0032). Réglages > Téléphone dit si Tailscale est installé et connecté, donne la commande
  `tailscale serve` à lancer (ou la lance après confirmation), et le QR code d'appairage pointe
  vers l'adresse HTTPS.
- Un guide pas à pas, pour Windows et pour le téléphone, dans la documentation.

### L'application installable (PWA)

- Le manifeste existe déjà (ADR 0034). S'y ajoute un **service worker** qui garde en cache la page
  et ses fichiers statiques seulement, **jamais les réponses de l'API** ni le contenu des
  terminaux : hors ligne, il montre « Polyagent est injoignable » au lieu d'une page blanche.
- Il fonctionne en HTTPS et sur `localhost` ; en `http://` sur le Wi-Fi, la page reste une page,
  sans service worker, comme aujourd'hui.
- En HTTPS, le micro du téléphone devient disponible : la voix y marche (ADR 0009, 0012).

### Les notifications, au contenu minimal

- **Web Push** : les clés VAPID sont créées par Polyagent au premier usage et gardées dans le
  dossier de données (lisibles par leur seul propriétaire). Le message passe par le service de
  notifications du navigateur (Google pour Android, Apple pour l'iPhone), chiffré de bout en
  bout ; c'est la seule chose qui sort de la machine.
- **Contenu minimal** : « Polyagent » et « <nom de l'agent> vous attend ». Ni la question, ni le
  projet, ni du code. Toucher la notification ouvre l'application sur cet agent, où la question
  se lit.
- Quand : un agent passe en attente d'une réponse (l'état vient de ses hooks, ADR 0048), une fois
  par attente, affichée même quand l'application est au premier plan : Safari sur iPhone retire
  l'abonnement d'une page qui reçoit des notifications sans les afficher.
- Le téléphone s'abonne par un bouton « Recevoir les notifications » (le navigateur demande la
  permission). L'abonnement est rattaché à l'appareil appairé : « Retirer » l'appareil supprime
  aussi ses abonnements.

## Découpage

1. La PWA : service worker, page hors ligne, installation.
2. Tailscale : détection, nom accepté, requêtes du nom Tailscale soumises à l'appairage, cookie
   `Secure`, QR code en HTTPS, guide.
3. Les notifications : clés VAPID, abonnement par appareil, envoi à l'attente d'un agent.

### Ajout du 2026-11-22 : l'app de l'écran d'accueil d'un iPhone

Sur iPhone, l'app ajoutée à l'écran d'accueil garde ses propres cookies, à part de Safari. Le
QR code s'ouvre dans Safari : l'app n'était jamais appairée et la personne devait recommencer à
chaque ouverture, en ajoutant un appareil de plus sur le PC. Désormais :

- le PC affiche, sous le QR code, le même appairage en **6 chiffres** ;
- la page « Cet appareil n'est pas appairé » a un champ pour les taper : l'app s'appaire elle-même ;
- cinq mauvais codes annulent l'appairage en cours ;
- un appareil appairé de nouveau sous le même nom (« iPhone » par défaut) remplace l'ancien.

## Conséquences

- Le téléphone pilote Polyagent de partout, en HTTPS, sans compte Polyagent ni relais.
- Il faut Tailscale sur le PC et sur le téléphone, et un compte Tailscale (gratuit pour un usage
  personnel) : c'est la seule dépendance externe, pour le transport seulement.
- Les notifications ajoutent une dépendance npm (`web-push`) et font sortir un message minimal
  par Google ou Apple.
- Sans Tailscale, rien ne change : le Wi-Fi en `http://` comme avant.
