# Polyagent dans Docker : installer, mettre à jour, sauvegarder

[English](en/installation-docker.md) · **Français**

**Option, réessayée le 17 décembre 2026** (installation, appairage, démo, agent factice, aperçu
live, redémarrage ; sauvegarde et restauration pas refaites). Le lancement habituel est sur le PC
(`pnpm demarrer`, [installation.md](installation.md)) ; Docker isole Polyagent du reste de la
machine, au prix de quelques limites (pas de trousseau, pas de téléphone par Tailscale).

Cette page s'adresse à la personne qui installe Polyagent et le garde à jour sur sa machine. Les
précautions de sécurité sont dans [`SECURITY.fr.md`](../SECURITY.fr.md), le choix de livrer Polyagent en
image Docker dans [l'ADR 0035](adr/0035-application-dans-docker.md).

Les commandes ont été essayées sur Docker Desktop sous Windows, avec Git Bash. Ce qui n'a pas été
essayé est écrit « non testé ». Les noms de volumes et d'image ci-dessous (`polyagent_polyagent-donnees`,
`polyagent-polyagent`) viennent du nom du dossier du dépôt (`polyagent`) : si le vôtre s'appelle
autrement, lisez les vrais noms avec `docker volume ls` et `docker image ls`.

## Installer

```bash
export POLYAGENT_PROJETS=/chemin/vers/mes/depots   # le dossier qui contient vos dépôts git
export ANTHROPIC_API_KEY=...                         # ou connecter un compte, voir plus bas
docker compose up --build -d polyagent
docker compose logs polyagent                        # contient l'adresse de première connexion
```

Ouvrez l'adresse `http://localhost:4000/appairer?code=…` des logs : le navigateur est appairé
une fois (le code vaut 1 heure, pour un seul navigateur). Pour un compte à la place d'une clé :
`docker compose exec polyagent claude`. Le port n'est publié que sur cette machine. Voir l'ADR 0035.

Premier essai, dans l'ordre :

1. Ouvrez l'adresse de première connexion et validez le formulaire (le nom de l'appareil est libre).
2. Connectez l'IA : `docker compose exec polyagent claude`, suivez la connexion, puis `/exit`.
3. Sur l'écran d'accueil, « Ouvrir un projet » : un dépôt du dossier monté. Puis ouvrez
   l'onglet **Direction** et créez un agent au rôle **Directeur**. Sans directeur, un chef
   de projet ne peut rien remonter : l'onglet Direction vide refuse ses comptes rendus et ses
   demandes. Attendez que le directeur soit au repos.
4. Dans l'onglet du projet, bouton **Chef de projet** : donnez un objectif court, choisissez au
   moins une équipe, puis répondez `o` au plan proposé.
5. Pour supprimer l'agent d'un essai, la croix de son panneau. `docker compose down` garde le
   compte de l'IA et les données ; `down -v` efface tout.

L'image contient Node, git, Java 21 et Maven 3.9, pour les projets à backend Java. Elle ne contient
pas Docker et ne reçoit pas `/var/run/docker.sock` : ce socket donnerait à l'IA le contrôle de votre
machine. Les tests qui demandent Docker (Testcontainers) se lancent sur votre machine, hors de
Polyagent.

Pour garder peu de programmes, donc peu de failles, l'image n'a ni compilateur C, ni Python, ni
client SSH : les dépôts distants s'y utilisent en `https`, avec un jeton. Si un de vos projets a besoin
de l'un d'eux (module Node natif sans version toute faite, adresse `git@…`), ajoutez-le dans une image
à vous, construite après celle de Polyagent :

```dockerfile
FROM polyagent-polyagent
USER root
RUN apt-get update && apt-get install -y --no-install-recommends build-essential python3 openssh-client
USER node
```

## Sous Linux, si votre identifiant d'utilisateur n'est pas 1000

Le conteneur tourne avec l'utilisateur `node` (identifiant 1000). Si le dossier de vos projets
appartient à un autre identifiant, ce qui est courant sous Linux (`id -u` ne répond pas 1000),
Polyagent ouvre vos dépôts mais ne peut pas y créer la branche d'un agent. Constaté avec un dépôt
appartenant à l'identifiant 2000 : la création d'un agent répond 500, `cannot lock ref
'refs/heads/agent/…': unable to create directory`. Sous Windows et macOS, Docker Desktop gère les
droits du dossier monté : cette section ne vous concerne pas.

Faites tourner le conteneur avec votre identifiant, une seule fois avant le premier lancement :

```bash
export POLYAGENT_UID=$(id -u) POLYAGENT_GID=$(id -g)
docker volume create polyagent_polyagent-donnees
docker volume create polyagent_polyagent-maison
docker run --rm --user root --entrypoint sh -e U=$POLYAGENT_UID -e G=$POLYAGENT_GID \
  -v polyagent_polyagent-donnees:/data -v polyagent_polyagent-maison:/home/node \
  polyagent-polyagent -c 'chown -R "$U:$G" /data /home/node'
docker compose up --build -d polyagent
```

Gardez `POLYAGENT_UID` et `POLYAGENT_GID` définis à chaque commande `docker compose` (par exemple
dans un fichier `.env` à côté du `docker-compose.yml`), sinon le conteneur repart avec 1000 et ne
peut plus écrire dans ses volumes. Si l'image n'existe pas encore, construisez-la d'abord avec
`docker compose build polyagent`.

Ce qui a été constaté avec l'identifiant 2000 : sans cette configuration, la création d'un agent
échoue ; avec l'identifiant 2000 et des volumes qui lui appartiennent, le serveur démarre, ouvre le
dépôt et crée un agent (worktree, branche `agent/…` dans le dépôt monté). Deux pièges relevés : le
conteneur s'arrête au démarrage si les volumes `/data` et `/home/node` n'appartiennent pas à
l'identifiant choisi (`EACCES`), et la forme `--entrypoint chown` laisse `/data` à l'identifiant
1000 sans erreur, d'où la forme `sh -c` ci-dessus. Non testé : l'écriture exacte ci-dessus avec les
variables `U` et `G` (l'essai a utilisé 2000 écrit en clair), des volumes déjà remplis par
l'identifiant 1000, une image reconstruite avec `ENV HOME=/home/node` (l'effet a été vérifié avec
`-e HOME=/home/node`).

## Où sont vos données

Trois endroits, qu'il faut connaître avant de mettre à jour ou de sauvegarder.

- Le volume `polyagent_polyagent-donnees`, vu dans le conteneur comme `/data`. Il contient l'état
  de Polyagent (`state/`, `reglages.json`, `appareils.json`, `comptes-rendus.json`), les dossiers
  de travail des agents (`agents/`, `depots/<nom>/agents/`), et le projet de démonstration
  (`project/`) avec le dépôt de l'onglet Direction (`direction/`).
- Le volume `polyagent_polyagent-maison`, vu comme `/home/node`. Il contient le compte de l'IA
  (`.claude.json`, `.claude/.credentials.json`) et ce que Claude Code a téléchargé.
- Le dossier de vos projets, monté sur `/workspace` (variable `POLYAGENT_PROJETS`). Ce sont vos
  dépôts git, sur votre disque, hors de Docker.

Les dossiers de travail des agents sont des _worktrees_ git : leur fichier `.git` renvoie au dépôt
qui les a créés. Pour le projet de démonstration, c'est `/data/project/.git/worktrees/<agent>`,
donc dans le volume `polyagent-donnees` (vérifié). Pour un dépôt de votre dossier monté, git range
les branches `agent/*` et les liens des worktrees dans le `.git` de ce dépôt, donc sur votre
disque, alors que les dossiers de travail restent dans `/data` (non testé ici : le dossier monté
était vide pendant l'essai). Conséquence : sauvegardez toujours `/data` **et** votre dossier de
projets ensemble, au même moment.

## Mettre à jour

Mettre à jour change l'image, jamais vos données : les volumes et le dossier monté restent.

1. Notez l'image actuelle pour pouvoir revenir en arrière :

   ```bash
   docker tag polyagent-polyagent:latest polyagent-polyagent:precedent
   ```

   La commande ne copie rien : elle ajoute un second nom à l'image actuelle (testé).

2. Sauvegardez d'abord (section suivante). Ce n'est pas obligatoire pour une mise à jour, mais c'est
   le seul moyen de revenir si quelque chose tourne mal.

3. Récupérez la nouvelle version et reconstruisez :

   ```bash
   git pull
   docker compose up -d --build polyagent
   ```

   Le conteneur est remplacé, les agents repartent avec leurs fichiers, leurs branches et leur
   historique (ADR 0020). L'appairage du navigateur et le compte de l'IA sont gardés : pendant les
   essais, plusieurs reconstructions de suite n'ont demandé ni nouvel appairage ni nouvelle connexion.

4. Vérifiez (section « Vérifier »).

`docker compose down` arrête et supprime le conteneur, pas les volumes. `docker compose down -v`
**efface aussi les volumes**, donc vos agents, vos réglages, l'appairage et le compte de l'IA. Ne
l'utilisez jamais pour une mise à jour.

Pas encore possible : `docker compose pull`. L'image n'est publiée dans aucun registre, elle se
construit chez vous depuis les sources. Cette page sera à reprendre quand elle le sera.

## Sauvegarder

Arrêtez Polyagent avant de copier : l'état est fait de fichiers JSON et de dépôts git que le
serveur écrit en permanence, et une copie faite pendant une écriture peut être incohérente.

```bash
docker compose stop polyagent
```

(Non testé : l'application tournait pendant les essais et n'a pas été arrêtée. La copie ci-dessous
a été faite avec elle en marche, sans erreur, mais ce n'est pas ce que nous recommandons.)

Puis une archive par volume, avec un conteneur jetable qui réutilise l'image de l'application, car
elle contient `tar` et ne demande aucun téléchargement. Les volumes sont montés en lecture seule
(`:ro`) : la commande ne peut rien y modifier.

```bash
mkdir -p ~/sauvegardes-polyagent
docker run --rm --user root --entrypoint tar \
  -v polyagent_polyagent-donnees:/volume:ro -v ~/sauvegardes-polyagent:/sauvegarde \
  polyagent-polyagent czf /sauvegarde/polyagent-donnees.tar.gz -C /volume .
docker run --rm --user root --entrypoint tar \
  -v polyagent_polyagent-maison:/volume:ro -v ~/sauvegardes-polyagent:/sauvegarde \
  polyagent-polyagent czf /sauvegarde/polyagent-maison.tar.gz -C /volume .
docker compose start polyagent
```

Sous Windows avec Git Bash, mettez `MSYS_NO_PATHCONV=1` devant chaque `docker run` et donnez le
dossier de sauvegarde en chemin Windows (`C:/Users/vous/sauvegardes-polyagent`), sinon Git Bash
déforme les chemins. C'est ainsi que ces commandes ont été essayées. Sous Linux et macOS, elles
n'ont pas été essayées telles quelles (`~/sauvegardes-polyagent`).

Sur les données d'essai, la sauvegarde a donné 24 Mo pour `donnees` et 181 Mo pour `maison`.

Sauvegardez aussi le dossier de vos projets (`POLYAGENT_PROJETS`), avec votre outil habituel ou en
poussant vos branches vers votre dépôt distant. Il n'est dans aucune de ces deux archives.

**Ces archives contiennent des secrets.** `polyagent-maison` contient le compte de l'IA
(`.claude/.credentials.json`) ; `polyagent-donnees` contient `reglages.json` (jeton git éventuel et clés de « Mes IA ») et
`appareils.json` (les appareils appairés). Rangez-les comme un mot de passe : disque chiffré ou
coffre, jamais dans un dépôt git ni un partage ouvert.

## Restaurer

À faire sur une installation neuve ou après une panne. Les trois étapes se font dans cet ordre.

1. Arrêtez et supprimez le conteneur, sans toucher aux volumes : `docker compose down`.

2. Remettez les volumes à zéro, puis restaurez. Une restauration dans un volume qui contient déjà
   des fichiers les mélange avec ceux de l'archive : partez d'un volume vide. La première commande
   **supprime les données actuelles** : ne la lancez que si vous avez la sauvegarde sous la main.

   ```bash
   docker volume rm polyagent_polyagent-donnees polyagent_polyagent-maison
   docker volume create polyagent_polyagent-donnees
   docker volume create polyagent_polyagent-maison
   docker run --rm --user root --entrypoint tar \
     -v polyagent_polyagent-donnees:/volume -v ~/sauvegardes-polyagent:/sauvegarde:ro \
     polyagent-polyagent xzpf /sauvegarde/polyagent-donnees.tar.gz -C /volume
   docker run --rm --user root --entrypoint tar \
     -v polyagent_polyagent-maison:/volume -v ~/sauvegardes-polyagent:/sauvegarde:ro \
     polyagent-polyagent xzpf /sauvegarde/polyagent-maison.tar.gz -C /volume
   ```

   `p` garde les propriétaires et les droits des fichiers : ils doivent rester ceux de
   l'utilisateur `node` du conteneur. Même remarque que plus haut pour Git Bash.

3. Remettez votre dossier de projets à son état de la sauvegarde, puis relancez :
   `docker compose up -d polyagent`.

Ce qui a été vérifié : la restauration de chacune des deux archives dans un volume de test séparé
(créé puis supprimé, vos volumes n'ont pas été touchés). Dans les deux cas la liste des fichiers,
leurs propriétaires, leurs droits et leurs tailles sont identiques à ceux des volumes d'origine,
sauf la taille d'un dossier dans `maison` (20 480 contre 28 672 octets), ce que le système de
fichiers choisit seul. Non testé : démarrer Polyagent sur les volumes restaurés, et la suppression
puis la recréation des vrais volumes décrites à l'étape 2.

## Revenir en arrière

Si la nouvelle version ne démarre pas ou se comporte mal, remettez l'ancienne image :

```bash
docker tag polyagent-polyagent:precedent polyagent-polyagent:latest
docker compose up -d --no-build polyagent
```

Ces deux commandes n'ont pas été lancées, pour ne pas interrompre l'application en cours
d'utilisation : non testées. Seule la création du nom `precedent` (étape 1 de la mise à jour) l'a
été. Si la nouvelle version
a changé des données de façon incompatible, restaurez aussi la sauvegarde faite avant la mise à jour.

## Annonces à voix haute (facultatif)

Polyagent peut dire à voix haute les comptes rendus, les rapports des chefs de projet, les
questions et les projets à l'arrêt (cocher « Annonces vocales » dans le panneau de commande
vocale, éteint par défaut). Sans rien installer, c'est la voix du navigateur qui lit. Pour une voix
française identique sur tous les navigateurs, la pile peut embarquer sa propre voix (Piper, derrière
Speaches) :

1. Dans un fichier `.env` à côté de `docker-compose.yml` : `POLYAGENT_VOIX_URL=http://voix:8000`.
2. `docker compose --profile voix up -d --build polyagent voix`.

Le service `voix` n'est jamais publié hors du réseau Docker : seul Polyagent lui parle. L'image
pèse environ 3 Go, et le modèle de la voix (quelques dizaines de Mo) se télécharge à la première
annonce, dans le volume `polyagent-voix`. `POLYAGENT_VOIX_MODELE` choisit une autre voix du
registre de Speaches. Si le service ne répond pas, le navigateur lit lui-même. Les choix et les
mesures sont dans [l'ADR 0037](adr/0037-annonces-vocales-et-voix-de-la-pile.md). Cette procédure a
été essayée sur le service seul ; l'enchaînement complet dans `docker-compose.yml` est non testé.

### Whisper : écouter la personne (facultatif)

Le même service `voix` sait aussi écouter, avec Whisper (ADR-0070) : bien meilleur que la
reconnaissance du navigateur sur les noms d'agents et les mots techniques, gratuit, et la voix ne
quitte pas la machine. Une fois le service lancé comme ci-dessus, choisir « Whisper, dans la pile
Docker » dans Réglages > Voix > « Qui écoute ta voix ». Le modèle `Systran/faster-whisper-small`
(environ 500 Mo) se télécharge à la première phrase (environ 30 s), puis une phrase prend environ
3 s sur un processeur. `POLYAGENT_ECOUTE_MODELE=Systran/faster-whisper-medium` est plus juste et
plus lent.

Avec Polyagent lancé sur le PC (`pnpm demarrer`) plutôt que dans Docker, lancer le service seul,
ouvert seulement sur la machine, puis donner son adresse à Polyagent :

```bash
docker run -d --name polyagent-voix -p 127.0.0.1:8000:8000 \
  -v polyagent-voix:/home/ubuntu/.cache/huggingface/hub ghcr.io/speaches-ai/speaches:latest-cpu
POLYAGENT_VOIX_URL=http://127.0.0.1:8000 pnpm demarrer
```

Essayé le 17 décembre 2026 sur le service seul (phrases dites par Piper, retranscrites par
Whisper) ; le micro d'un vrai navigateur est non testé.

## Vérifier

Après une installation, une mise à jour ou une restauration :

- `docker compose ps` doit afficher le conteneur `healthy` (le contrôle interroge `/api/health`
  toutes les 30 secondes ; laissez-lui quelques dizaines de secondes après le démarrage).
- Depuis la machine, `curl http://127.0.0.1:4000/api/health` répond **401** tant que ce navigateur
  n'est pas appairé : c'est normal, l'application n'est pas en panne. Dans le conteneur, la réponse
  est `{"ok":true}` :

  ```bash
  docker compose exec polyagent node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>r.text()).then(console.log)"
  ```

- L'image utilisée : `docker image ls polyagent-polyagent`. Après une mise à jour, le numéro d'image
  change ; `docker inspect polyagent-polyagent-1 --format '{{.Image}}'` donne celui du conteneur.
- La version de l'IA embarquée : `docker compose exec polyagent claude --version`. Polyagent n'a
  pas de commande qui affiche son propre numéro de version ; la version de son code est celle du
  dépôt (`git log -1`).
- Ouvrez la page : vos agents sont là, avec leurs branches et leur historique, et le compte de l'IA
  est toujours connecté.
