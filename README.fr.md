# Polyagent

[English](README.md) · **Français**

**Polyagent, votre usine à projets en musique**

De l'idée au produit, que vous sachiez coder ou non, vous dirigez vos équipes d'agents IA :
innovation, design, développement, juridique (RGPD, AI Act) et marketing.

Et chaque agent joue de son instrument : le code qu'il écrit devient la musique de votre projet.

IDE où plusieurs agents IA codent en parallèle, chacun dans son terminal, son worktree git et sa
branche, organisés en équipes (directeur, chef de projet, chefs d'équipe, agents), avec un schéma
de l'architecture et un aperçu live reliés entre eux.

- **Développeur** : vous gardez la main sur chaque ligne. Terminaux, branches, diffs et éditeur sont
  sous vos yeux, et rien n'est fusionné sans votre accord.
- **Sans savoir coder** : apportez votre idée et vos règles, le directeur s'occupe du reste. Il
  organise les équipes, suit le travail et vous demande votre avis quand ça compte.

![Polyagent : deux agents, le schéma, un fichier dans l'éditeur et l'aperçu live](docs/apercu.png)

### Vidéo de démo (1 min 30)

[![Démo : d'une phrase à une boîte à rythmes qui marche, construite et testée par une équipe d'agents](docs/media/demo-apercu.png)](docs/media/demo.mp4)

D'une phrase à une boîte à rythmes qui marche : vous donnez un but au directeur et dites quand c'est
fini, il crée les cartes, et les agents les codent, les testent et les relisent l'une après l'autre.
Chaque carte n'est fusionnée qu'avec votre accord. De vrais agents Claude Code, attentes accélérées
(environ deux heures en tout). Interface et légendes en anglais.

### Le Bureau

![Le Bureau : les agents dans un open space, l'un d'eux lève la main avec sa question](docs/bureau.png)

Le bouton « Bureau » montre vos agents dans un open space, à la place des terminaux. Ce qu'ils font est
vrai : à leur bureau ils travaillent, la main levée ils attendent votre réponse (la question est écrite
au-dessus), un dossier à la main leur travail est prêt à fusionner. Un clic ouvre leur terminal. Leurs
pauses café et le chat ne sont qu'un décor, sans jeton dépensé.
[Voir la vidéo](docs/media/bureau-fr.mp4) (tournée avec des agents factices).

**Vous décidez, le directeur fait le lien** : il vous présente les questions des agents et les règles
proposées par les équipes juridique, design et marketing, avec leur source, puis transmet vos
réponses. Les règles validées s'affichent dans la vue « Métier » et les développeurs les suivent.

**Ou laissez-le mener** : avec « Autonomie », le directeur fait réaliser les cartes du tableau et répond
seul aux agents, ou crée les cartes d'un but que vous donnez. Fusionner, pousser, supprimer, dépenser
et les règles métier restent à vous, et chaque décision est notée avec sa raison.

**Pas de panne silencieuse** : quand l'IA d'un agent s'arrête toute seule, Polyagent le dit en moins
d'une minute et un clic la relance sur sa conversation.

**Le code en musique** : une musique d'ambiance au choix, un instrument par agent, jouée avec les lignes
qu'il écrit ; celle d'un projet se rejoue. Le navigateur la fabrique : aucun jeton dépensé.

Vos IA : Claude Code, Codex, OpenCode, DeepSeek, Kimi, GLM ou Ollama, par abonnement ou clé
d'API. Près de la fin d'un quota, le travail passe à une autre IA ; s'il n'en reste aucune, les
agents écrivent leur passation et se mettent en pause, puis reprennent au retour du quota.

Où en est le projet : le prototype (phases 0 à 8) est complet ; depuis, équipes et chefs, onglet
Direction, tableau agile et Jira, idées et études, téléphone, écran d'accueil, configuration
guidée, script d'installation, interface en anglais, directeur autonome. Voir la [Roadmap](docs/roadmap.md) et le [Changelog](CHANGELOG.md).

## Installer

Windows, macOS ou Linux, il faut seulement git :

```bash
git clone https://github.com/Aloune04/polyagent.git
```

Puis `installer.cmd` (double-clic, Windows) ou `./installer.sh` (Linux, macOS) : il installe ce
qui manque (Node 22, pnpm, dépendances, Claude Code) et crée un raccourci « Polyagent ». Pas à
pas, et installation à la main : [`docs/installation.md`](docs/installation.md).

## Démarrer

Le raccourci « Polyagent », ou `pnpm demarrer`. La page s'ouvre sur http://localhost:4000, sur
l'**écran d'accueil** : rien ne tourne avant le choix d'un projet.

La première fois, le **démarrage guidé** aide à connecter vos IA, GitHub et Jira ;
« Configurer plus tard » la passe. « Nouveau projet » mène ensuite d'une idée à un dépôt :

- **L'idée est prête** : quelques mots, le suivi (Kanban intégré, Jira ou sans tableau), les équipes.
  Le chef de projet et le directeur démarrent avec le projet, sauf si vous décochez la case.
- **L'idée est encore floue** : des agents l'étudient d'abord. Vous suivez leur travail et leur
  répondez sur la page Idées ; l'étude conseille les équipes, puis vous lancez le projet ou un POC.

La première fois qu'un agent travaille dans un dépôt, Claude Code demande s'il peut lui faire
confiance : l'agent attend votre réponse. Pour visiter sans dépenser de jetons : « Ouvrir un
projet » › « Projet de démo », et des agents factices.

Une fois que vous avez des projets, « Agents à relancer » dit qui repart avec le projet choisi : les
chefs (par défaut), tous, ou **aucun**. Reprendre un projet relance ses agents, avec de vrais jetons
dépensés. Le logo Polyagent ramène à l'accueil ; les agents continuent leur travail.

Le bouton « Aide » de la page explique le principe ; le [guide](docs/guide.md) détaille chaque
fonction.

## Documentation

| Document                                      | Contenu                                                     |
| --------------------------------------------- | ----------------------------------------------------------- |
| [Installation](docs/installation.md)          | installer par système, lancer, parcours de test             |
| [Guide](docs/guide.md)                        | utiliser Polyagent : équipes, bureau, tableau, fusion, voix |
| [Vision](docs/vision.md)                      | pourquoi Polyagent, principes, tri des idées                |
| [Spécification](docs/spec.md)                 | ce que fait le logiciel, règles, API, limites               |
| [Décisions (ADR)](docs/adr/README.md)         | les choix d'architecture et leurs raisons                   |
| [Runbook](docs/runbook.md)                    | réglages, variables d'environnement, données, dépannage     |
| [Téléphone](docs/telephone-tailscale.md)      | le téléphone de partout avec Tailscale, l'application       |
| [Docker](docs/installation-docker.md)         | option : Polyagent isolé dans un conteneur                  |
| [Développer Polyagent](docs/developpement.md) | `pnpm dev`, scripts, structure, tests, vérifier sous Linux  |
| [Roadmap](docs/roadmap.md)                    | fait, à venir                                               |
| [Changelog](CHANGELOG.md)                     | ce qui a changé                                             |
| [Sécurité](SECURITY.fr.md)                    | précautions et signalement des failles                      |

## Limites connues et travaux en cours

Polyagent est un projet personnel, utilisé tous les jours mais encore jeune. Ce qui manque :

- **Anglais, presque partout** : il se choisit sur l'écran d'accueil ou dans Réglages > Apparence.
  Les consignes données aux agents et les documents de départ d'un projet restent en français
  (aide bienvenue).
- **Voix expérimentale, à améliorer** : la reconnaissance du navigateur écorche les mots
  techniques ; Whisper (local ou d'OpenAI, Réglages > Voix) fait mieux, mais essayé avec un vrai
  micro, le rendu n'est pas encore satisfaisant ([#1](https://github.com/Aloune04/polyagent/issues/1),
  aide bienvenue). Le mot d'éveil « Dis Polyagent » dépend du navigateur
  ([#3](https://github.com/Aloune04/polyagent/issues/3)).
- **Coûts mesurés pour Claude Code seulement** : les agents Codex, Gemini et Aider marchent, mais
  leurs jetons ne sont pas comptés ([#2](https://github.com/Aloune04/polyagent/issues/2)).
- **Sauvegarde et restauration Docker** pas réessayées depuis novembre 2026
  ([#4](https://github.com/Aloune04/polyagent/issues/4)).
- **Windows** : certains tests du serveur demandent `bash` ; les lancer sous Docker
  (`docker compose run --rm --build verifications`).

Tous les sujets ouverts : [issues](https://github.com/Aloune04/polyagent/issues).

## Sécurité

Chaque terminal est un vrai shell avec les droits de l'utilisateur qui lance le serveur. Le
serveur n'écoute que sur `127.0.0.1`. Les jetons des Réglages sont dans le trousseau du système.
Les agents n'ont pas les secrets du serveur et Claude Code y refuse push et écriture hors de leur
worktree : ce sont des garde-fous, pas un bac à sable. Détails : [`SECURITY.fr.md`](SECURITY.fr.md).

## Licence

[MIT](LICENSE) : vous pouvez utiliser, copier, modifier et redistribuer Polyagent, y compris dans
un projet fermé, à condition de garder la mention de copyright et le texte de la licence.
