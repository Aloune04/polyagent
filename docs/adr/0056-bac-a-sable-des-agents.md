# 0056. Le bac à sable des agents : des garde-fous d'abord, un conteneur au choix ensuite

- Statut : acceptée (temps 1 fait le 2026-11-18 ; temps 2 à décider plus tard)
- Date : 2026-11-18
- Complète : ADR 0003 (build sur copie), ADR 0032 (origine des requêtes), ADR 0038 (mode auto),
  ADR 0042 (vérifications déclarées), ADR 0049 (préparation du worktree), ADR 0055 (secrets)

## Contexte

Le plan le note depuis le début : « les agents exécutent des commandes. Prévoir un sandbox
(conteneur ou utilisateur restreint) et une liste de commandes autorisées ». La liste existe
(mode auto, ADR 0038 et 0042). Le bac à sable, non.

Aujourd'hui, chaque agent tourne dans un terminal du poste (node-pty), avec le compte de la
personne. Son IA lit et écrit partout où ce compte le peut, pas seulement dans son worktree. Son
terminal hérite des variables du serveur, donc d'un éventuel `MULTI_IDE_GIT_TOKEN`. Rien ne
l'empêche de pousser, de lire un `.env` d'un autre projet, ni de joindre n'importe quelle adresse.
Claude Code demande la permission pour ses commandes, mais une réponse « oui » trop rapide, une
règle trop large ou un outil MCP suffisent.

Deux familles de réponses existent :

1. **Isoler** : l'agent tourne dans un conteneur (Docker) ou sous un autre compte. Il ne voit que
   son worktree. C'est la vraie protection, mais elle coûte cher sous Windows : Docker Desktop
   obligatoire, montages de fichiers lents, `node_modules` partagés par jonction (ADR 0049) à
   revoir, connexion de Claude Code à refaire dans le conteneur, serveur MCP `polyagent` à joindre
   depuis le conteneur, cache Maven (`~/.m2`) à monter. Un compte Windows restreint est pire :
   mot de passe à gérer, droits de fichiers à poser, rien de portable vers macOS.
2. **Encadrer** : l'agent reste sur le poste, mais Polyagent lui pose des limites qu'il ne choisit
   pas. Moins solide contre une IA malveillante, mais efficace contre les accidents, qui sont le
   risque réel d'un usage personnel.

## Décision

En deux temps.

**Temps 1 : des garde-fous pour tous les agents** (environ une demi-journée).

- **Variables** : le terminal d'un agent ne reçoit plus les secrets du serveur
  (`MULTI_IDE_GIT_TOKEN`, clés et jetons connus), seulement ce que son fournisseur demande.
- **Règles de Claude Code posées par Polyagent** dans les réglages du worktree, hors dépôt :
  interdits `git push`, `git remote`, `rm -rf` hors du worktree, la lecture des fichiers de
  secrets (`.env`, clés, `.npmrc`, `.git-credentials`) et l'écriture hors du worktree. Le mode
  « bypass permissions » refusé à l'ouverture.
- **Un rappel dans les consignes** de chaque agent : son dossier, ce qu'il ne doit pas toucher.
- Le chef de projet, qui n'écrit pas de code, garde ses outils MCP actuels.
- Limite assumée : une règle de lecture ne couvre pas une commande Bash qui lit le même fichier
  (`cat .env`). Seul le temps 2 l'empêche vraiment.

**Temps 2 : un conteneur au choix, par projet** (environ 2 à 3 jours, plus tard).

- Réglage « Agents dans un conteneur », éteint par défaut, proposé seulement quand Docker répond.
- Une image par projet (Node, Java…), le worktree monté seul, le réseau limité à l'API du modèle
  et au registre de paquets, le cache Maven ou npm monté en lecture.
- Le terminal de l'agent devient un `docker exec` ; le reste de Polyagent ne change pas.

Le compte Windows restreint est écarté.

## À trancher plus tard

- Le temps 1 est choisi et fait (2026-11-18).
- Ajout du 2026-11-20 : le terminal et les scripts d'un agent reçoivent `GIT_TERMINAL_PROMPT=0`
  et `GCM_INTERACTIVE=never`. Un `git fetch` ou `git pull` d'agent qui demande un identifiant
  échoue dans son terminal, au lieu d'ouvrir la fenêtre de connexion GitHub de Git Credential
  Manager sur l'écran de la personne.
- Le temps 2 vaut-il son coût pour un usage personnel avant le passage en open source ?
- Le bac à sable natif de Claude Code (isolation des commandes Bash) est à vérifier sous Windows
  avant de lancer le temps 2 : s'il suffit, le conteneur devient inutile.

## Conséquences

- Temps 1 : un accident d'agent (push, suppression, secret lu) devient impossible ou demande une
  autorisation explicite ; aucune dépendance nouvelle.
- Temps 1 : une règle trop stricte gêne un agent légitime. Chaque refus se voit dans son
  terminal, et la liste se relit comme celle du mode auto.
- Temps 2 : la vraie isolation, au prix de Docker et d'un démarrage plus lent de chaque agent.
- Le build sur copie (ADR 0003) et les vérifications (ADR 0042) tournent toujours sur le poste :
  le temps 2 devra décider s'ils passent aussi dans le conteneur.
