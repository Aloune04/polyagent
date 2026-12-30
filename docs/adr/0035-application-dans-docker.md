# 0035. Polyagent livré comme une image Docker

- Statut : acceptée
- Date : 2026-10-20

## Contexte

Polyagent doit se commercialiser et marcher sur le Windows, le macOS ou le Linux du client.
Les tests montrent que le code est correct sous Linux, pas que l'application tourne chez le
client. Trois choix ont été faits avec la personne : le client installe une image Docker, il apporte
sa propre clé ou son compte pour l'IA, et ses projets sont un dossier de sa machine monté dans
le conteneur.

## Décision

- `Dockerfile.app` construit le serveur et la page compilée (`pnpm build`) sur Node 22, avec
  git, les outils de `node-pty` et Claude Code (`@anthropic-ai/claude-code`, sans mise à jour
  automatique). Le serveur tourne avec l'utilisateur `node`, pas `root`.
- `docker compose up --build polyagent` lance l'application : `HOST=0.0.0.0` dans le
  conteneur, mais le port n'est publié que sur `127.0.0.1:4000` de la machine. Chaque terminal
  est un vrai shell : l'application n'est jamais publiée au-delà de cette machine.
- Volumes : `/workspace` (les dépôts du client, `POLYAGENT_PROJETS`), `/data` (état et
  réglages), `/home/node` (compte et réglages de l'IA).
- L'IA : `ANTHROPIC_API_KEY` passe au conteneur, ou `docker compose exec polyagent claude`
  connecte un compte, gardé dans `/home/node`. Polyagent ne lit ni ne garde ces secrets.
- Dans un conteneur, le navigateur arrive par la passerelle Docker : pour le serveur ce n'est
  pas « ce PC » (ADR-0034). Au lieu d'élargir ce qui compte comme local, le serveur applique la
  règle du réseau : un appareil doit être appairé. Avec `MULTI_IDE_APPAIRAGE=demarrage`, il
  écrit dans ses logs une adresse `http://localhost:4000/appairer?code=…`, valable 1 heure
  pour un seul navigateur. Les appareils appairés gardent leur cookie (un an) ; la gestion des
  appareils reste réservée à une requête locale, donc indisponible depuis le navigateur.

## Conséquences

- Le code de première connexion est dans les logs : qui lit les logs du conteneur (donc le
  compte Docker de la machine) peut s'appairer. C'est déjà le pouvoir d'un compte qui lance
  des commandes dans le conteneur.
- Un dossier de projets monté sous Linux garde le propriétaire de l'hôte : `git` accepte
  `safe.directory '*'`, mais l'écriture demande que l'utilisateur du conteneur y ait droit
  (`user:` dans le compose si l'identifiant de l'utilisateur n'est pas 1000).
- Les commits des agents portent `Polyagent <polyagent@localhost>` tant que le client ne
  définit pas `GIT_AUTHOR_NAME` et les variables voisines.
- La mise à jour, la sauvegarde et la restauration sont décrites dans
  `docs/installation-docker.md`. Le modèle de sécurité chez le client est dans `SECURITY.md`.
- Polyagent est prévu pour une personne par installation : ni comptes ni accès distant sécurisé.
- Complément du 30 décembre 2026 : l'image part de `node:22-trixie-slim`, prend les correctifs de
  sécurité à sa construction, et les compilateurs restent dans une étape à part. Un projet qui
  compile un module natif, ou un dépôt en `git@…` (le client SSH n'y est plus), doit les ajouter (voir `docs/installation-docker.md`).
- Pas encore fait : image publiée dans un registre (donc pas de `docker compose pull`), licence
  d'utilisation (faite : MIT, voir `LICENSE`).
