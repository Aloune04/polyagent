# 0015. Un chef par équipe sous le chef de projet

- Statut : acceptée
- Date : 2026-10-08

## Contexte

Avec les équipes dev, design et marketing (ADR 0014), le chef de projet créait et suivait seul
tous les agents : une dizaine de terminaux à surveiller et à relayer pour un objectif un peu
large. La personne qui pilote veut aussi pouvoir s'adresser à chaque équipe sans passer par
lui, et choisir les équipes dont un projet a besoin.

## Décision

- Chaque équipe a un chef d'équipe : un rôle avec les outils de l'IDE (`outils: polyagent`),
  désigné par `chef` dans le fichier de l'équipe. Polyagent fournit `chef-dev`, `chef-design`
  et `chef-marketing`, sur Claude Code avec Sonnet pour limiter le coût ; le chef de projet
  reste sur Opus.
- Le chef de projet crée le chef de chaque équipe dont l'objectif a besoin, un seul par
  équipe, avec sa part de l'objectif. Le chef d'équipe crée et suit les agents de son équipe,
  et rend compte au chef de projet par `message_agent`, qui fait le relais entre équipes
  (design, puis développement, puis marketing). Une équipe sans chef (définie par un projet)
  reste menée directement par le chef de projet.
- L'IDE vérifie ces règles à la création (`parent` dans `POST /api/agents`, que le serveur MCP
  passe pour l'agent qui l'utilise) : un chef d'équipe ne crée que les rôles de son équipe, le
  chef de projet que les chefs des équipes choisies. Le serveur MCP montre à un chef d'équipe
  les seuls agents de son équipe et son chef de projet, et ne le laisse écrire qu'à eux. Les
  messages entre chefs portent le nom de l'expéditeur (« [Chef d'équipe dev] … »).
- Les équipes d'un projet se choisissent en créant le chef de projet ou depuis son badge
  (`PUT /api/teams`), et sont gardées dans l'état de l'IDE (`teams.json`). Par défaut, toutes.
- La frise groupe les agents par équipe, le chef en tête. À la voix, « le chef » reste le chef
  de projet ; « le chef design », « le chef de l'équipe dev » désignent un chef d'équipe.

## Conséquences

- Le chef de projet ne suit plus qu'une poignée de chefs ; chaque chef d'équipe a un contexte
  court, centré sur son métier.
- Un chef d'équipe créé par le chef de projet lance ses agents sans redemander : le « oui » de
  la personne qui pilote porte sur le plan d'ensemble. Créé directement par elle, il propose
  son plan et attend son « oui ».
- Plus de terminaux pour un même objectif : chef de projet et trois chefs en prennent quatre.
  La limite par défaut (8, `MAX_TERMINALS`) devient courte avec les trois équipes.
- La garde reste humaine : aucun chef ne commite, ne fusionne ni ne pousse.
- Les règles de création sont dans le serveur, celles de lecture et de message dans le serveur
  MCP : un outil qui appelle l'API directement peut écrire à n'importe quel agent, comme
  l'interface.
