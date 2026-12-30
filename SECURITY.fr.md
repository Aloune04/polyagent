# Sécurité

[English](SECURITY.md) · **Français**

## Signaler une faille

Merci de ne pas ouvrir d'issue publique pour une faille. Utilisez le signalement privé de
GitHub : onglet **Security** du dépôt, puis **Report a vulnerability**. Décrivez la faille, les
étapes pour la reproduire et son impact. Vous recevrez une réponse dès que possible.

Seule la branche `main` est maintenue.

## Ce qu'il faut savoir avant de lancer Polyagent

Polyagent est un prototype prévu pour tourner sur votre propre machine, pour vous seul.

- Chaque terminal est un vrai shell avec les droits de l'utilisateur qui lance le serveur, et
  les agents IA y exécutent des commandes. Il n'y a pas de bac à sable, seulement des
  garde-fous (ADR-0056) : le terminal d'un agent ne reçoit pas les secrets du serveur, et Claude
  Code y refuse `git push`, `git remote`, la lecture des fichiers de secrets et l'écriture hors
  de son worktree. Une commande Bash peut encore contourner une règle de lecture.
- Le serveur n'a pas de comptes. Par défaut il n'écoute que sur `127.0.0.1`. Avec
  `pnpm demarrer --reseau` (ou `HOST=0.0.0.0`), il écoute aussi sur le Wi-Fi, mais seuls les
  appareils appairés depuis le PC (QR code, Réglages > Téléphone) y ont accès (ADR-0034). La
  connexion n'est pas chiffrée (http) : à réserver au réseau de la maison.
- Le serveur refuse les requêtes qui agissent et les WebSocket venues d'une autre page que la
  sienne (en-tête `Origin`), et toute adresse qui ne désigne pas la machine (ADR-0032). Une
  page web malveillante ouverte dans le même navigateur ne peut donc pas le piloter.
- Les jetons et clés des Réglages (GitHub, Jira, OpenAI, OpenLegi, fournisseurs) sont gardés
  dans le trousseau du système (ADR-0055) ; là où il ne répond pas (Docker, Linux sans bureau),
  dans `reglages.json`, lisible par son propriétaire seul.
- Le jeton git (Réglages > GitHub ou `MULTI_IDE_GIT_TOKEN`) est envoyé en en-tête HTTP au moment
  du push. Il n'est jamais écrit dans la config git, dans les journaux ni renvoyé au navigateur. N'écrivez pas de
  jeton dans l'adresse du dépôt distant.
- Ne confiez à un agent que des dépôts et des commandes que vous accepteriez de lancer vous-même.

Sont dans le périmètre : contournement de l'écoute locale ou du contrôle d'origine, fuite du jeton git, exécution de
commandes sans action de l'utilisateur hors du terminal d'un agent, accès à des fichiers hors
des dossiers du projet par l'API.

## Installer Polyagent chez un client (Docker)

L'image Docker ne change pas le modèle de sécurité : elle l'entoure. Ce qui suit dit ce que
l'installation protège, ce qu'elle ne protège pas, et ce que le client ne doit pas faire.
La sauvegarde et la mise à jour sont dans [`docs/installation-docker.md`](docs/installation-docker.md) :
les archives de sauvegarde contiennent le compte de l'IA et les appareils appairés, à ranger comme un
mot de passe.

### Ce qui est en place

- Le port n'est publié que sur `127.0.0.1:4000` de la machine (`docker-compose.yml`). Dans le
  conteneur le serveur écoute sur toutes les interfaces, mais seul ce port est relié à l'extérieur.
- Le serveur tourne avec l'utilisateur `node` (identifiant 1000), pas `root`.
- Un navigateur ne peut piloter Polyagent qu'après un appairage : le code est écrit dans les logs
  du conteneur, vaut 1 heure et ne sert qu'à un navigateur (ADR-0035). Les requêtes venues d'une
  autre page web sont refusées (ADR-0032).
- Le jeton git n'est écrit ni dans les journaux ni dans la config git (voir plus haut).

### Ce qu'un agent peut faire

Un agent travaille dans un vrai shell du conteneur. Il n'y a pas de bac à sable entre lui et le
conteneur. Il peut donc :

- lire et modifier **tous les fichiers du dossier de projets monté** (`POLYAGENT_PROJETS`), pas
  seulement le projet sur lequel il travaille, et y supprimer des fichiers ;
- lire le compte Claude connecté, gardé dans le volume `/home/node`, et la clé
  `ANTHROPIC_API_KEY` que Claude Code utilise (les autres secrets du serveur ne sont pas donnés
  à son terminal, ADR-0056) ;
- lire les données de Polyagent (volume `/data`), où sont les jetons des Réglages faute de
  trousseau dans le conteneur ;
- lire la clé du fournisseur qui le sert, si vous en avez réglé un (voir plus bas) : elle est dans
  l'environnement de son terminal ;
- joindre Internet : Polyagent ne limite pas le réseau du conteneur.

Les fichiers de l'ordinateur en dehors du dossier monté ne sont pas visibles du conteneur.

### Si vous faites servir des agents par un autre fournisseur

« Mes IA » (Réglages > IA) permet de faire tourner Claude Code sur DeepSeek, Kimi, GLM ou Ollama
(ADR-0036, ADR-0069). Rien n'est actif tant que vous n'en avez pas ajouté un avec sa clé. Quand un agent est servi par un
de ces fournisseurs :

- **tout ce que l'agent lit ou écrit part chez ce fournisseur** : le code du projet, les fichiers
  qu'il ouvre, vos consignes. DeepSeek, Kimi et GLM ont leurs serveurs en Chine ; ne leur donnez pas
  de code qui touche à des données personnelles ou confidentielles. Ollama garde tout sur la machine
  (ou sur celle dont vous donnez l'adresse) ;
- la clé du fournisseur est gardée dans le trousseau (dans Docker : `reglages.json`, lisible par
  son propriétaire seul), jamais renvoyée à la page, et donnée au terminal de l'agent : l'agent peut la lire. Utilisez une clé à
  plafond de dépense, et révoquez-la chez le fournisseur si le conteneur est compromis ;
- la clé Anthropic n'est jamais envoyée à ce fournisseur : Polyagent la retire du terminal de
  l'agent ;
- l'adresse d'Ollama est la seule modifiable. Dans Docker, `localhost` désigne le conteneur, pas
  votre machine : donnez l'adresse de l'hôte.

Ces points viennent de la lecture du code (`providers.ts`, `settings.ts`, `terminals.ts`). Aucun
essai avec un vrai fournisseur n'a été fait pour les vérifier.

### Ce que le client doit faire

- Monter un dossier qui ne contient que les dépôts confiés à Polyagent, jamais son dossier
  personnel ni un disque entier.
- Garder ses dépôts sauvegardés ailleurs (un dépôt distant suffit) : un agent peut y écrire.
- Préférer une clé d'API réservée à Polyagent, avec une limite de dépense, plutôt qu'une clé
  partagée avec d'autres outils.
- Ne confier à un agent que des dépôts et des consignes qu'il accepterait de lancer lui-même.
- Ne pas partager le code d'appairage des logs : il donne la main sur des shells.

### Ce que le client ne doit pas faire

- Ne pas changer `127.0.0.1:4000:4000` en `4000:4000` ni en une autre adresse : les shells
  seraient joignables depuis le réseau, sans chiffrement (http) ni comptes.
- Ne pas placer Polyagent derrière un proxy ou un tunnel public (Internet) : il n'y a pas de comptes,
  et l'appairage par code ne protège pas une adresse publique.

### Accéder à Polyagent depuis une autre machine

Polyagent n'a pas de comptes. Installé sur un PC (pas dans Docker), on y accède de partout par
Tailscale, en HTTPS, chaque appareil appairé par un code (ADR-0053, guide
[`docs/telephone-tailscale.md`](docs/telephone-tailscale.md)) : jamais publié sur Internet. Pour
l'image Docker sur un serveur distant, un tunnel SSH vers `127.0.0.1:4000` garde le port fermé
au réseau ; cette méthode n'a pas été testée avec Polyagent.
