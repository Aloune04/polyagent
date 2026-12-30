# Étude : un veilleur pour Polyagent lui-même

Date : 2026-11-11. Statut : proposition, rien n'est implémenté.

## 1. En bref

- **Le besoin.** Que les agents soient toujours au top, efficaces et réguliers : bien outillés, bien
  branchés sur leurs sources, et au courant de ce qui change dans leur métier (un nouveau modèle, un
  nouveau système de voix, un nouveau texte de loi).
- **Le constat.** Rien, dans Polyagent, ne regarde ça. Les versions de ses serveurs MCP sont figées
  dans le code et déjà en retard (§4). La clé d'un service comme OpenLegi n'est vérifiée qu'à
  l'enregistrement. Aucune fiche ne dit si la source d'un agent juridique répond encore, ni si une
  meilleure existe.
- **Le veilleur de Polyagent aurait trois regards** (§3) :
  1. **Les outils** : les versions de Claude Code, des serveurs MCP, des plugins, les modèles.
  2. **Les sources de chaque agent** : un agent juridique est-il bien connecté à Légifrance et
     EUR-Lex, le jeton marche-t-il, la source répond-elle, existe-t-il une meilleure source ?
  3. **Les tendances de chaque métier** : ce qui est nouveau dans la spécialité de chaque équipe.
- **Ce n'est pas le rôle du responsable des compétences, ni du coach** (§2). Le coach améliore
  _comment_ un agent fait son métier, à partir de son travail. Le responsable décide quelles
  _fiches_ valent pour tous les projets. Le veilleur vérifie _avec quoi_ un agent travaille et _ce
  qui change autour de lui_. Quand la veille appelle un changement de fiche, elle passe par le
  responsable, qui le teste (§2).
- **Ce qui est faisable.** Les versions et l'état des sources se vérifient par un script gratuit,
  sans IA. L'IA ne sert qu'à lire les nouveautés et à rédiger des propositions (§5, §8).
- **Ce que je recommande.** D'abord un constat sans IA (outils et sources de chaque rôle), à la
  demande ; ensuite les propositions et les tendances, lues par une IA ; ensuite la régularité
  (§8). La personne applique toujours elle-même (ADR 0025).

## 2. Qui fait quoi : le coach, le responsable, le veilleur

Une image pour s'y retrouver : dans un club de sport, le **coach** regarde jouer les joueurs et
ajuste leurs consignes ; le **responsable des compétences** décide quelles consignes valent pour
tout le club ; le **veilleur** s'occupe du matériel et de ce qui se passe ailleurs : il vérifie que
les équipements et les sources sont à jour, et repère les nouveautés du métier.

|                         | Coach de compétences                                                                         | Responsable des compétences                                                                                        | Veilleur (existant)                                                            | Veilleur de Polyagent (proposé)                                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **Où il vit**           | Dans un projet, équipe recherche et innovation                                               | Onglet Direction                                                                                                   | Dans un projet, équipe recherche et innovation                                 | Onglet Direction                                                                                         |
| **Ce qu'il regarde**    | Le travail des agents du projet (commits, blocages) et les bonnes pratiques de chaque métier | Ce que les coachs trouvent dans tous les projets                                                                   | Les technologies du projet de la personne : ses dépendances, ses concurrents   | Les outils de Polyagent, **les sources de chaque agent** et **les tendances de chaque métier**           |
| **Ce qu'il change**     | Le texte des fiches de rôle (`.polyagent/roles/`), des skills du projet                      | Les fiches de rôle de Polyagent, pour tous les projets                                                             | Rien (un rapport)                                                              | Rien : des propositions (une version d'outil, une source à ajouter à un rôle, une technologie à essayer) |
| **Résultat**            | Une branche du projet que la personne fusionne                                               | Des versions de fiches, testées au banc d'essai (A contre B), que la personne applique dans Réglages > Compétences | `docs/innovation/veille-AAAA-MM-JJ.md`                                         | Une liste de propositions dans Réglages, que la personne applique                                        |
| **Comment il décide**   | Par la preuve : un problème constaté, avec le commit ou l'erreur                             | Par la preuve, plus un banc d'essai : zéro régression                                                              | Par des sources datées, classées « à adopter / essayer / surveiller / éviter » | Par une comparaison de versions et de dates, un test d'état des sources, puis la lecture des nouveautés  |
| **Ce qui le déclenche** | Une tâche donnée par le chef de projet                                                       | Quand la personne ou le directeur le lance                                                                         | Une tâche donnée par le chef de projet                                         | À la demande, puis à intervalle régulier                                                                 |
| **Pour qui**            | Le projet                                                                                    | Tous les projets                                                                                                   | Le projet                                                                      | Polyagent lui-même                                                                                       |

### 2.1 Répartition des tâches, une par une

La question que chacun pose :

- **Compétences** (le coach dans le projet, le responsable pour tous) : « comment un agent fait-il
  mieux son métier avec ce qu'il a ? » Ils changent des **textes** : les consignes et les skills.
- **Veilleur techno** : « avec quoi un agent travaille-t-il, et qu'est-ce qui a changé dehors ? »
  Il regarde des **outils, des sources, des versions, des modèles, des tendances**. Il ne change rien.

| #   | Tâche                                                                                    | Compétences (coach, responsable)                                   | Veilleur techno                                  | Qui applique                                            |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------ | ------------------------------------------------------- |
|     | **A. Les consignes et les skills des agents**                                            |                                                                    |                                                  |                                                         |
| 1   | Repérer qu'une consigne est floue ou fausse, à partir du travail des agents              | **Coach** (preuve : commit, erreur, blocage)                       | —                                                | —                                                       |
| 2   | Réécrire la fiche d'un rôle pour un projet                                               | **Coach**, sur la branche du projet                                | —                                                | La personne fusionne                                    |
| 3   | Proposer une nouvelle version de fiche valable pour tous les projets                     | **Responsable**                                                    | —                                                | La personne, dans Réglages > Compétences                |
| 4   | Tester une fiche (ancienne contre nouvelle) avant de l'appliquer                         | **Responsable** (banc d'essai)                                     | —                                                | —                                                       |
| 5   | Proposer un skill (une procédure partagée par plusieurs rôles)                           | **Coach**                                                          | —                                                | La personne fusionne                                    |
| 6   | Dire comment un bon métier se pratique aujourd'hui (bonnes pratiques)                    | **Coach** (recherche web)                                          | —                                                | —                                                       |
|     | **B. Les outils et les sources des agents**                                              |                                                                    |                                                  |                                                         |
| 7   | Version d'un serveur MCP figée en retard (Playwright, Semgrep…)                          | —                                                                  | **Veilleur** (compare aux registres)             | La personne, dans Réglages > Outils                     |
| 8   | Claude Code de l'image Docker en retard                                                  | —                                                                  | **Veilleur**                                     | La personne reconstruit l'image                         |
| 9   | Source d'un agent en panne ou jeton expiré (OpenLegi, Context7…)                         | —                                                                  | **Veilleur** (test d'état, sans IA)              | La personne, dans Réglages                              |
| 10  | Plugin de Claude Code à mettre à jour                                                    | —                                                                  | **Veilleur**                                     | La personne lance la commande                           |
| 11  | Source disponible mais branchée sur personne (RNE, BODACC, BOFiP)                        | **Responsable** décide et teste l'ajout à la fiche                 | **Veilleur** la trouve et la transmet            | La personne, dans Réglages > Compétences                |
| 12  | Rôle sans aucune source (traducteur, rédacteur UX)                                       | **Responsable** écrit la fiche                                     | **Veilleur** le signale et cherche des sources   | La personne                                             |
|     | **C. Ce qui change dehors**                                                              |                                                                    |                                                  |                                                         |
| 13  | Nouveau modèle d'IA, ou modèle retiré                                                    | **Responsable** teste si une fiche en dépend                       | **Veilleur** le signale, avec la date de retrait | La personne règle les modèles par difficulté (Réglages) |
| 14  | Nouveau système de voix, nouvelle technologie utile                                      | —                                                                  | **Veilleur** (« à essayer »)                     | La personne décide d'essayer                            |
| 15  | Nouveau texte de loi, nouvelle décision de justice pour les juristes                     | **Coach** réécrit la consigne si la _méthode_ change               | **Veilleur** signale le texte et la source       | La personne                                             |
| 16  | Nouvelle source ouverte (base de jurisprudence, glossaire)                               | **Responsable** si elle change une fiche                           | **Veilleur** la découvre                         | La personne                                             |
|     | **D. Le suivi**                                                                          |                                                                    |                                                  |                                                         |
| 17  | Fiche de forme d'un rôle : sources, outils, retard                                       | —                                                                  | **Veilleur** compile                             | —                                                       |
| 18  | Fiche de forme d'un rôle : version de la fiche, dernière mise à jour, version en attente | **Responsable**                                                    | —                                                | —                                                       |
| 19  | Mesures de l'agent : durée des tâches, builds abandonnés, coût                           | Polyagent les mesure déjà, le **responsable** les lit pour décider | Le **veilleur** les affiche à côté des sources   | —                                                       |

**Les règles de frontière**

1. **Ça change un texte** (une consigne, un skill) : c'est aux compétences. **Ça change un outil, une
   source, une version ou un modèle** : c'est au veilleur.
2. **Le veilleur ne change jamais une fiche, et les compétences ne changent jamais un outil.** Chacun
   reste dans son domaine.
3. **Une preuve interne** (le travail des agents) : compétences. **Un fait externe** (sorti, retiré,
   en panne) : veilleur.
4. **Quand un fait externe appelle un changement de fiche** (lignes 11, 12, 13, 15, 16), le veilleur
   transmet, le responsable décide et teste (banc d'essai), la personne applique.
5. **La personne applique toujours** (ADR 0025) : aucun des deux n'applique rien.

**Est-ce le rôle du responsable des compétences ?** Non, pas aujourd'hui. Sa fiche et l'ADR 0025
lui donnent une seule mission : améliorer les **fiches de rôle** (les consignes), à partir de ce que
les coachs ont vu, avec un banc d'essai. Il a le web, mais aucun outil pour regarder l'état d'un
serveur MCP, la version d'un outil ou la santé d'une source, et rien ne le déclenche à intervalle
régulier. Deux manières de lui donner cette charge, ou de la confier à un autre :

|                                         | Élargir le responsable des compétences                                                            | Un veilleur à part (ma proposition)                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Nombre d'agents dans l'onglet Direction | Inchangé                                                                                          | Un de plus                                                         |
| Cohérence du rôle                       | Mélange deux métiers : décider d'une consigne (par la preuve) et surveiller le monde (en continu) | Un métier par agent                                                |
| Coût                                    | Opus, une session longue pour tout                                                                | Un script gratuit pour le constat, Sonnet pour lire les nouveautés |
| Régularité                              | Doit être lancé à la main ou par le même minuteur                                                 | Peut tourner chaque semaine sans toucher aux fiches                |
| Risque                                  | Un seul agent qui à la fois observe et propose des changements de fiches : moins de garde-fous    | La veille ne peut rien changer seule : elle transmet               |

**Ma proposition : un veilleur à part, qui alimente le responsable.** Le veilleur trouve (« OpenLegi
propose le registre du commerce, aucune fiche ne l'utilise »), le responsable décide et teste (il
écrit la fiche du DPO avec cette source, la compare à l'ancienne sur le banc d'essai) et la personne
applique. Tout ce qui n'est pas une fiche (version d'un outil, source en panne, modèle retiré) ne
passe pas par le responsable : la personne l'applique directement dans Réglages.

**Les deux regardent le web, pour des questions différentes.** Le coach demande « comment un
bon juriste, un bon testeur travaille-t-il aujourd'hui ? » et réécrit la consigne. Le veilleur
demande « quelles sont les sources, les outils et les technologies disponibles pour ce métier, et
ceux de mon agent sont-ils à jour ? » et propose un changement de branchement ou d'outil. Exemple :
une nouvelle méthode de revue de licences, c'est le coach (une consigne) ; une nouvelle base de
jurisprudence ouverte, c'est le veilleur (une source à brancher).

**Pourquoi ce n'est pas le veilleur qui existe déjà.** Le rôle `veilleur` surveille la technologie
_du projet de la personne_ (son `package.json`, ses concurrents). Il ne sait rien de Polyagent et
n'est lancé que si un chef de projet le décide.

## 3. Les trois regards du veilleur

### 3.1 Les outils

Les versions de Claude Code, des serveurs MCP et des plugins, et le cycle de vie des modèles. Voir
§4 (l'état actuel) et §5 (comment on les lit).

### 3.2 Les sources de chaque agent

Chaque fiche de rôle dit à quels serveurs MCP son agent est connecté (champ `mcp:`) et s'il a le
web (`autoriser: WebSearch, WebFetch`). Voici la carte, lue dans les 30 fiches de
`packages/server/equipes/roles/` :

| Source                                 | Agents connectés                                                     | Ce qu'on peut vérifier                                   |
| -------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- |
| Légifrance (OpenLegi)                  | chef-juridique, dpo, juriste-ia, juriste-licences, juriste-marketing | Le jeton est-il encore valable ? La source répond-elle ? |
| EUR-Lex (OpenLegi)                     | dpo, juriste-ia, juriste-marketing                                   | Idem                                                     |
| Context7                               | architecte, dev-back, dev-front                                      | Le serveur distant répond-il ?                           |
| Playwright                             | designer-ux, dev-front, testeur                                      | Version, démarrage                                       |
| Chrome DevTools                        | designer-ui, dev-front, seo                                          | Version, démarrage                                       |
| axe-core (accessibilité)               | designer-ux, testeur                                                 | Version, démarrage                                       |
| Semgrep                                | relecteur, securite                                                  | Version, règles à jour                                   |
| Socket                                 | dev-back, juriste-licences, securite                                 | Le serveur distant répond-il ?                           |
| arXiv                                  | critique, innovateur, veilleur                                       | Version, démarrage                                       |
| Exa                                    | innovateur, redacteur-marketing, veilleur                            | Le serveur distant répond-il ?                           |
| Le web (recherche et lecture de pages) | coach-competences, innovateur, responsable-competences, veilleur     | Autorisé ou non                                          |

Neuf rôles n'ont **aucune** source : les chefs de projet, de design, de développement, d'innovation
et de marketing, le directeur, le directeur financier, le guide, le rédacteur UX et le traducteur.

Ce que le veilleur peut dire, par exemple :

- « Le jeton OpenLegi ne répond plus : vos cinq agents juridiques travaillent sans source (ils
  marquent chaque référence "à vérifier") ». Aujourd'hui, le jeton n'est vérifié qu'à
  l'enregistrement.
- « OpenLegi prévoit aussi le registre du commerce (RNE), le BODACC et le BOFiP, mais aucune fiche
  ne les utilise : le DPO pourrait vérifier une société, le juriste de licences une annonce légale. »
- « Un nouveau serveur MCP de jurisprudence existe : à essayer pour le juriste IA. »
- « Le rédacteur UX et le traducteur n'ont aucune source : un dictionnaire ou un glossaire en
  ligne leur servirait. »

Ce regard a deux parties : la **santé** (la source répond-elle, le jeton marche-t-il ?) se vérifie par
script, sans IA ; la **découverte** (existe-t-il mieux ?) demande de lire et de juger.

### 3.3 Les tendances de chaque métier

Une veille par équipe, sur ses thèmes. Elle répond à « qu'y a-t-il de nouveau que mes agents
devraient connaître ou utiliser ? » :

| Équipe                  | Thèmes à suivre (exemples)                                                                                                               |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| dev                     | Nouvelles versions majeures des frameworks, failles, outils de test et de revue, nouveaux serveurs MCP utiles                            |
| design                  | Accessibilité (RGAA, WCAG), outils de maquettage, nouveaux composants et pratiques d'interface                                           |
| marketing               | Référencement, outils d'écriture assistée, règles des plateformes                                                                        |
| juridique               | Nouveaux textes (RGPD, règlement européen sur l'IA, décisions de la CNIL), jurisprudence récente, nouvelles sources officielles ouvertes |
| innovation et direction | Nouveaux modèles d'IA, nouveaux systèmes de voix (parler et écouter), nouveaux agents et protocoles                                      |

Chaque trouvaille est classée « à adopter / à essayer / à surveiller / à éviter » (comme le rôle
`veilleur` actuel), avec sa source, sa date, **les rôles concernés** et ce que ça coûterait.
Exemple : « Un nouveau moteur de voix français sort : à essayer. Il s'ajouterait à Réglages > Voix
comme une classe de plus (ADR 0039). »

### 3.4 Une fiche de forme par rôle

Ces trois regards donnent, pour chaque rôle, une fiche à lire d'un coup d'œil :

- ses **sources** (elles répondent-elles ?) et ses **outils** (version, retard) ;
- sa **fiche** (version en usage, date de la dernière mise à jour, version proposée en attente) ;
- ce que Polyagent **mesure déjà** : durée des tâches comparée à l'estimation, builds que
  l'agent n'arrive pas à corriger, coût par niveau de difficulté.

Un rôle dont une source est en panne, dont un outil a trois versions de retard ou dont les tâches
s'allongent apparaît en tête de liste : c'est ainsi qu'on voit qui n'est « plus au top » sans
relire 30 fiches.

## 4. Ce qui vieillit aujourd'hui dans Polyagent (relevé du 11 novembre 2026)

Versions figées dans `packages/server/src/outils.ts`, comparées aux registres publics :

| Outil                              | Version figée | Dernière publiée | Écart                            |
| ---------------------------------- | ------------- | ---------------- | -------------------------------- |
| Playwright (MCP)                   | 0.0.83        | 0.0.85           | 2 versions                       |
| Chrome DevTools (MCP)              | 1.10.1        | 1.13.0           | 3 versions mineures              |
| Accessibilité, axe-core (MCP)      | 1.1.0         | 1.1.1            | 1 correctif                      |
| Semgrep                            | 1.180.0       | 1.185.0          | 5 versions                       |
| arXiv (MCP)                        | 0.8.2         | 0.8.2            | à jour                           |
| Claude Code, image Docker de ce PC | 2.1.308       | 2.1.322          | 14 versions (environ 2 semaines) |

Constats dans le code :

- Les cinq serveurs MCP locaux sont **figés exprès** (une version exacte, pour qu'un changement
  ne casse pas les agents sans prévenir). C'est prudent, mais **personne ne les relève**.
- Trois serveurs MCP sont distants (Context7, Socket, Exa) : leur éditeur les met à jour sans que
  Polyagent le voie.
- Dans `Dockerfile.app`, Claude Code s'installe sans version à la construction et
  `DISABLE_AUTOUPDATER=1` : la version est celle du jour de la construction.
- Les six plugins de Claude Code sont des commandes que la personne lance une fois.
- Les modèles des fiches sont des alias (`haiku`, `sonnet`, `opus`) : un retrait de modèle gêne moins
  qu'avec des identifiants datés, mais le choix par niveau de difficulté se règle à la main.

## 5. Ce qu'on peut surveiller sans IA, et ce qui demande de lire

| Ce qu'on surveille                | Source lisible par un programme                                                               | Clé ?                   | Fréquence des changements                                                       |
| --------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------- |
| Version de Claude Code            | `npm view @anthropic-ai/claude-code dist-tags` ; `claude --version` pour la version installée | Non                     | Une version tous les 1 à 3 jours (v2.1.318 le 4 nov. 2026, v2.1.322 le 10 nov.) |
| Nouveautés de Claude Code         | API GitHub `anthropics/claude-code/releases`                                                  | Non                     | Idem                                                                            |
| Versions des serveurs MCP         | Registre npm (`registry.npmjs.org/<paquet>/latest`), PyPI (`pypi.org/pypi/<paquet>/json`)     | Non                     | Variable                                                                        |
| Santé d'un serveur MCP distant    | Une requête de test (Context7, Socket, Exa)                                                   | Selon le serveur        | Au moment de la vérification                                                    |
| Santé du jeton OpenLegi           | La vérification de l'enregistrement (Réglages), rejouée                                       | Le jeton de la personne | Au moment de la vérification                                                    |
| Plugins officiels                 | Dépôt `anthropics/claude-plugins-official` ; `claude plugin list --json --available`          | Non                     | Plusieurs commits par jour                                                      |
| Retraits de modèles               | Page des dépréciations d'Anthropic (pas d'API)                                                | Non                     | Préavis d'au moins 60 jours                                                     |
| Liste et cycle de vie des modèles | `GET /v1/models` (champs `lifecycle`, `retires_at`)                                           | Clé d'API Console       | Plusieurs par trimestre                                                         |
| Nouveaux serveurs MCP             | `registry.modelcontextprotocol.io` (en préversion)                                            | Non                     | Inconnue                                                                        |
| Skills                            | Aucune version : empreinte des fichiers `SKILL.md`                                            | Non                     | Selon le projet                                                                 |

**Un script suffit** pour tout ce qui est une comparaison de numéros ou de dates, ou un test d'état.
Il est gratuit, rapide et ne peut pas être détourné par un texte piégé. **Une IA** ne sert qu'à lire
les nouveautés (« cette version corrige un défaut de sécurité », « cette base de données ouvre une
nouvelle source ») et à rédiger la proposition en français.

**À ne pas croire sur parole** : le registre officiel des serveurs MCP est en préversion et en
retard sur npm (l'entrée de Context7 y affichait 1.0.0 alors que npm en était à 1.0.25). Il sert à
_découvrir_ des serveurs, jamais à connaître la dernière version, et ses entrées sont du contenu
non fiable (des serveurs tiers y portent le nom d'un éditeur sans être de lui).

## 6. Ce qu'une mise à jour change en pratique

Appliquer une proposition ne veut pas dire modifier le code de Polyagent à la main :

- **Serveur MCP local** : la version est dans `outils.ts`. Il faudrait pouvoir la **surcharger dans
  les réglages** (`outilsVersions`) : la personne clique « Appliquer », Polyagent utilise la
  nouvelle version pour les agents créés ensuite, et un clic revient en arrière.
- **Source à ajouter à un rôle** (un serveur de plus dans `mcp:`) : c'est un changement de fiche, donc
  il passe par le responsable des compétences et le banc d'essai (ADR 0025).
- **Claude Code dans Docker** : la proposition dit « reconstruire l'image » avec la commande de
  la page d'installation (`docker compose build --no-cache`). Polyagent ne reconstruit rien seul.
- **Plugin de Claude Code** : la proposition donne la commande `claude plugin update …` à copier.
- **Modèle retiré** : la proposition dit quels niveaux de difficulté l'utilisent (Réglages) et
  quel remplaçant l'éditeur conseille.

## 7. Quand et comment le lancer

Polyagent n'a **aucun planificateur**. Les options, avec leurs limites vérifiées dans la
documentation de Claude Code :

| Option                                                      | Fonctionne si             | Limites                                                                                           |
| ----------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------- |
| **Bouton « Vérifier les outils »** (à la demande)           | Toujours                  | Il faut y penser : un indicateur « dernière vérification il y a N jours » le rappelle             |
| Minuteur dans Polyagent (une fois par semaine, par exemple) | Polyagent tourne          | À écrire ; ne tourne pas si le PC dort                                                            |
| `claude -p` lancé par le planificateur du système           | La machine est allumée    | Demande un compte connecté ou une clé d'API ; hors Docker, sauf si le conteneur tourne en continu |
| `/loop` de Claude Code                                      | Une session reste ouverte | Expire après 7 jours, intervalle minimum 1 minute                                                 |
| Tâches planifiées dans le nuage (`/schedule`)               | Un abonnement Claude      | Préversion ; elles ne voient ni les fichiers ni `claude --version` de ton PC                      |

Recommandation : **à la demande d'abord**, avec le script de comparaison (sans IA, gratuit). Un
minuteur interne vient ensuite s'il se révèle utile : il n'ajoute que le déclenchement, pas de
nouvelle logique.

## 8. Conception proposée

**Étape 1 : le constat, sans IA (petit).**

- Un module serveur `veille.ts` qui, pour chaque outil de `outils.ts`, compare la version figée à
  celle du registre (npm, PyPI), lit la version de Claude Code de l'image (`claude --version`) et
  celle de npm, et note la date.
- **Les sources de chaque agent** : pour chaque source utilisée par une fiche (§3.2), un test
  d'état : le serveur distant répond-il, le jeton OpenLegi est-il encore valable (la vérification
  d'enregistrement de Réglages, rejouée), le programme local (`npx`, `uvx`) est-il installé.
- Une zone dans **Réglages > Outils** : pour chaque outil et chaque rôle, « version actuelle /
  dernière version / état de la source / dernière vérification », avec un bouton « Vérifier
  maintenant ». Rien d'appliqué, rien de modifié.

**Étape 2 : les propositions (moyen).**

- Un rôle `veilleur-polyagent` (onglet Direction, Sonnet, lecture seule) lancé par le bouton. Il lit
  les notes de version des outils en retard et écrit une proposition par outil : ce qui change, le
  risque, « à appliquer », « à attendre » ou « à éviter », avec sa source et sa date.
- Le même rôle fait **la veille de chaque équipe** (§3.3) : une page par équipe, les nouveautés
  classées « à adopter / à essayer / à surveiller / à éviter », les rôles concernés, et, pour une
  source, la proposition exacte (« ajouter `rne` à la fiche du DPO »). Il la **transmet au
  responsable des compétences**, qui la teste au banc d'essai si elle change une fiche.
- Un bouton « Appliquer » par proposition pour les serveurs MCP (surcharge de version dans les
  réglages, retour en un clic). Pour Claude Code, les plugins et les modèles, la commande à copier.

**Étape 3 : la régularité (petit).**

| Vérification                                                                             | Fréquence                                 | IA ?                              |
| ---------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------- |
| Versions des outils, état des sources de chaque agent                                    | Chaque jour, ou au démarrage de Polyagent | Non, gratuit                      |
| Nouveautés et tendances de chaque équipe                                                 | Chaque semaine                            | Oui, Sonnet, une équipe à la fois |
| Alerte importante : source en panne, faille de sécurité, retrait de modèle sous 60 jours | Dès qu'on la détecte                      | Non                               |

Une alerte importante est dite à voix haute par le directeur (annonces vocales) et affichée dans
Réglages ; le reste attend la prochaine consultation. Cela ne tourne que si Polyagent tourne : une
vérification manquée est rattrapée au prochain démarrage (§7).

**Coût.** Étape 1 : aucun jeton. Étape 2 : une session de quelques minutes avec Sonnet par
vérification (quelques milliers de jetons de lecture). Étape 3 : l'étape 1 est gratuite, l'IA ne
tourne que s'il y a du nouveau.

**Les tests.** Le module de comparaison et les tests d'état se testent avec de faux registres et de
faux serveurs, comme les moteurs de voix (`voix.test.ts`). Un test navigateur vérifie la zone dans
Réglages > Outils.

## 9. Sécurité

Un agent qui lit des pages web ou des notes de version peut y rencontrer des instructions
malveillantes (injection de prompt). Le veilleur doit donc :

- **ne rien écrire** : pas d'accès en écriture au dépôt, ni de commande qui modifie quoi que ce soit ;
- n'avoir que des **lectures** : `npm view`, `claude --version`, des pages de domaines connus
  (npmjs, PyPI, GitHub, la documentation d'Anthropic) ;
- sortir **une liste de propositions** que la personne applique elle-même (ADR 0025), jamais une
  action ;
- traiter les registres et les notes comme du **contenu non fiable** : ne jamais exécuter une
  commande tirée d'une page ;
- ne jamais envoyer de clé ni de jeton dans une requête : le test d'état d'un serveur à jeton se
  fait côté serveur de Polyagent, pas par l'agent.

La documentation de Claude Code recommande aussi d'isoler les appels web (conteneur ou bac à sable)
et de refuser par défaut les commandes réseau. La syntaxe exacte d'une liste d'autorisation pour
`WebFetch` n'a pas été vérifiée : à tester avant de s'y fier.

## 10. Questions pour la personne qui pilote

1. **Un veilleur à part, ou élargir le responsable des compétences ?** Je propose un veilleur à part
   qui alimente le responsable (§2).
2. Le veilleur peut-il proposer de **changer une version figée** (par exemple Playwright 0.0.83 vers
   0.0.85) ou seulement la signaler ? Je propose « proposer, appliquer par un clic, revenir en un clic ».
3. Faut-il surveiller aussi les **nouveaux serveurs MCP** du registre officiel (en préversion, avec
   des entrées peu fiables) ? Je propose de ne le faire qu'à la demande.
4. Qui reçoit l'alerte « mise à jour importante » : le directeur (qui le dit à voix haute), ou une
   simple pastille dans Réglages ?
5. **Quelles équipes d'abord ?** Je propose le juridique (une source en panne ou un texte de loi
   nouveau y coûte le plus cher), puis le développement.
6. Quelle **fréquence** pour les tendances : chaque semaine, ou chaque mois (moins de jetons, moins
   d'information) ?
7. Faut-il **tester** une mise à jour avant de l'appliquer (le banc d'essai du responsable des
   compétences coûte deux agents par tâche) ? Je propose un test fumée : lancer l'outil et vérifier
   qu'il répond, sans banc d'essai complet.

## 11. Ce qui n'est pas vérifié

- Les versions de la section 4 ont été lues dans npm et PyPI le 11 novembre 2026 ; seule la
  dernière version de chaque outil a été regardée, pas ses notes.
- La carte des sources (§3.2) vient du champ `mcp:` des fiches ; je n'ai pas vérifié que chaque
  agent s'en sert réellement dans son travail, ni que les trois autres services d'OpenLegi (RNE,
  BODACC, BOFiP) sont déjà branchés côté serveur.
- Le retrait annoncé de `claude-sonnet-4-5-20250929` au 30 novembre 2026 vient de la page des
  dépréciations, lue par une recherche : à relire avant de s'en servir.
- La possibilité d'appeler `GET /v1/models` avec le seul abonnement (sans clé d'API Console) n'est
  pas confirmée.
- Un flux RSS officiel de Claude Code, la limite de débit de l'API GitHub sans clé et les tâches
  planifiées de GitHub Actions n'ont pas été vérifiés.
- Une règle d'Anthropic réservant l'authentification par abonnement à l'usage individuel de Claude
  Code est citée par un blog tiers ; elle n'a pas été vérifiée dans les conditions officielles et
  concerne le choix d'automatiser des sessions de ce type.

## 12. Sources

- Claude Code : installation et versions, https://code.claude.com/docs/en/setup ; dépôt
  https://github.com/anthropics/claude-code (releases et CHANGELOG).
- Modèles : https://platform.claude.com/docs/en/api/models-list ;
  https://platform.claude.com/docs/en/about-claude/model-deprecations.
- Plugins : https://code.claude.com/docs/en/plugins ; dépôt
  https://github.com/anthropics/claude-plugins-official.
- Registre des serveurs MCP : https://modelcontextprotocol.io/registry/about.
- Planification : https://code.claude.com/docs/en/headless ;
  https://code.claude.com/docs/en/routines.
- Registres : https://registry.npmjs.org, https://pypi.org.
- Dans le dépôt : ADR 0025 (responsable des compétences), `packages/server/src/outils.ts`,
  `Dockerfile.app`, `packages/server/equipes/roles/{coach-competences,responsable-competences,veilleur}.md`.
