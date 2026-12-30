# 0068. Basculer d'une IA à l'autre sans rien perdre, avec une mémoire de projet

- Statut : acceptée, faite (2026-12-15) : Codex, mémoire, bascule, OpenCode
- Date : 2026-12-15
- Complète : ADR-0036 (fournisseurs de Claude Code), ADR-0040 (difficulté et modèle par tâche),
  ADR-0048 (hooks de Claude Code), ADR-0020 (reprise des agents)

## Contexte

Pendant l'usage réel de décembre 2026, deux limites sont apparues :

- La personne a un abonnement ChatGPT avec Codex (`codex login`, connexion « chatgpt »), mais
  Polyagent ne permet de le choisir que pour un agent créé à la main. Réglages > Fournisseurs ne
  connaît que des API au format d'Anthropic, branchées derrière Claude Code. Un rôle (chef, dev…)
  ne peut pas tourner sous Codex, et un chef sous Codex n'aurait pas ses outils (le MCP de
  Polyagent n'est passé qu'à `claude`).
- Quand l'abonnement Claude atteint sa limite (« usage limit reached », « limit reached ∙ resets
  15h »), l'agent s'arrête et attend. Personne ne prend le relais, alors qu'une autre IA est
  disponible. L'agent qui a atteint sa limite ne peut même plus écrire sa passation.

La personne veut pouvoir passer d'une IA à l'autre selon le quota ou selon celle qui fait le
mieux un type de travail (Claude Code, Codex, OpenCode et ses modèles, IA locale), sans perdre ni
code ni contexte. C'est aussi l'idée notée le 8 décembre : « toute IA pour tout agent », avec une
mémoire de projet lisible par toute IA.

Ce qui existe déjà : le code d'un agent est dans son worktree et sa branche (il ne dépend pas de
l'IA) ; le vidage de contexte avec passation (`.polyagent/passation.md`, puis relance) ; la
commande de vidage par IA (`/clear`, `/new` pour Codex) ; le modèle par rôle et la difficulté.

## Décision

### 1. Des moteurs, chacun avec son adaptateur

Un **moteur** est le programme lancé dans le terminal de l'agent : `claude`, `codex`,
`opencode`. Chaque moteur a un adaptateur dans le serveur (`moteurs.ts`) qui dit :

- comment le lancer avec un modèle, des consignes et les outils MCP de Polyagent (chefs et
  directeur compris) : `--mcp-config` pour Claude Code, `-c mcp_servers.polyagent.*` pour Codex,
  un `opencode.json` dans le dossier d'état pour OpenCode ;
- comment Polyagent sait qu'il travaille ou attend : hooks pour Claude Code (ADR-0048), `notify`
  pour Codex (fin de tour), sinon l'activité du terminal (`activity.ts`) ;
- sa commande de vidage, de reprise, et les phrases qui disent qu'il a atteint sa limite ;
- s'il est prêt : programme présent et connecté (`~/.codex/auth.json` pour Codex, sans jamais lire
  ni renvoyer le jeton ; `opencode auth list` pour OpenCode).

Les fournisseurs de l'ADR-0036 restent des variantes de Claude Code (même moteur, autre API).

### 2. Pour chaque rôle, une IA préférée et des IA de secours

Réglages > IA (nouvel onglet, qui reprend Fournisseurs) montre les moteurs avec leur état
(« connecté par ton abonnement ChatGPT ») et, pour chaque rôle, une liste ordonnée : la première
est l'IA préférée, les suivantes servent de secours. Par défaut : Claude Code seul, comme
aujourd'hui. Exemple : développeur front = Codex puis Claude Code ; chef de projet = Claude Code
puis Codex.

### 3. La bascule

Une bascule remplace l'IA d'un agent, **dans le même terminal, le même worktree, la même
branche**. Elle a trois déclencheurs :

- **limite atteinte** : la phrase de limite du moteur est lue dans le terminal. Polyagent bascule
  seul vers l'IA de secours suivante du rôle et retient l'heure de retour (« resets 15h ») : le
  moteur n'est plus choisi pour ce rôle avant cette heure. Sans secours, l'agent passe « en
  attente de quota » (plus d'alerte « à l'arrêt » pour lui) et repart à l'heure dite ;
- **choix de la personne** : bouton « Changer d'IA » sur le terminal de l'agent ;
- **choix d'un chef** : outil MCP `changer_ia` (agent, moteur, raison), pour confier un type de
  travail à l'IA qui le fait le mieux.

Déroulé, qui ne perd rien :

1. Si l'IA actuelle répond encore (choix, pas limite), elle écrit sa passation comme pour un
   vidage de contexte. Si elle a atteint sa limite, **Polyagent écrit la passation lui-même** :
   tâche, étape du plan, branche, commits depuis la base, fichiers modifiés non commités,
   dernières erreurs de build, derniers comptes rendus et questions, et les notes de la mémoire
   de l'agent (point 4).
2. Rien n'est commité, rien n'est effacé : les modifications en cours restent dans le worktree,
   la nouvelle IA les voit par `git status`.
3. L'ancienne IA est quittée, la nouvelle est lancée avec `.polyagent/agent.md` (tâche +
   passation) et les mêmes outils.
4. Chaque bascule est notée dans la frise de l'agent, dans `bascules.jsonl` du dossier d'état du
   projet, et dite à son chef. Le badge du terminal montre l'IA en cours.

Le moteur en cours est gardé avec l'agent (`agents.json`) : une reprise (ADR-0020) relance la
bonne IA.

### Complément du 22 décembre 2026 — Prévenir l’épuisement de Claude

Le 22 décembre, Claude Code a signalé « You've hit your 5-hour limit ». Le terminal ne
reconnaissait pas cette variante. En cas d’erreur, Claude Code envoie `StopFailure` à la
place de `Stop`. Sans cet événement, la vérification s’arrêtait après vingt secondes,
avant que le suivi d’activité déclare l’agent au repos au bout d’une minute.

Pour les abonnements de « Mes IA » (ADR-0069), la barre d’état de Claude transmet au serveur
local les mesures de `rate_limits.five_hour` et `rate_limits.seven_day` à partir de 90 %.
Chaque mesure contient la période, le pourcentage et la date de renouvellement. Les jetons
du projet et la taille du contexte ne permettent pas de déduire le solde de l’abonnement.
La commande de barre d’état personnelle continue à recevoir son entrée habituelle.

Codex fournit ses compteurs dans les événements `token_count` des sessions locales.
Avant l’attribution d’un travail, Polyagent consulte les dernières mesures disponibles dans
une portion limitée de ces journaux. Aucun contenu de conversation n’est transmis. Les deux
abonnements ont chacun leurs fenêtres de consommation et leurs dates de renouvellement.
Une clé ou un fournisseur local est suivi séparément, même quand son programme est Claude Code.

À 90 %, le serveur laisse finir les tours en cours. Avant de transmettre le prochain
message, il cherche dans « Mes IA » un abonnement ou une IA locale sous le seuil et permis
pour le rôle et le projet. Les autres agents gardent leur IA. Polyagent écrit la passation
et remet la consigne une seule fois. Les nouveaux agents suivent cette préférence sauf
choix explicite. Les commandes tapées directement dans le terminal restent manuelles.

Quand tous les abonnements approchent du plafond, les agents peuvent utiliser le solde
disponible. Après épuisement, tout secours configuré et permis peut prendre le relais,
y compris une clé. Si les variables du fournisseur changent, le terminal est recréé dans le
même worktree pour isoler les clés. Sans secours, Polyagent vérifie chaque minute si une
autre IA devient disponible. Les compteurs restent en mémoire jusqu’au renouvellement ou
à l’arrêt du serveur. Avant le premier relevé, si la mesure manque ou si un tour franchit
le plafond, la détection du refus reste nécessaire.

### Complément du 30 décembre 2026 — Les derniers échanges

Un directeur sous Codex, à court de crédit, a été remplacé par Claude. Son carnet était vide : la
nouvelle IA ne savait rien de ce que la personne avait décidé avec l'ancienne. Quand l'IA n'écrit
pas sa passation, Polyagent y joint la fin de sa conversation, lue dans les fichiers que Claude Code
et Codex gardent sur le PC (`exchanges.ts`) : seulement les messages, sans les résultats des outils,
8 000 caractères au plus. Ils sont cités (`>`) pour ne pas se mélanger aux titres d'`agent.md`.

Conséquence : ces messages sont lus par la nouvelle IA, donc envoyés à son fournisseur, comme le
reste de la passation. OpenCode n'est pas couvert.

### 4. La mémoire de projet

Un dossier `memoire/` par projet, en Markdown, dans le dossier d'état du projet (hors du dépôt,
pour qu'aucune branche ne la réécrive ni n'entre en conflit) :

- `memoire/projet.md` : ce que toute IA doit savoir (objectif, décisions, pièges, commandes) ;
- `memoire/agents/<agent>.md` : le carnet de chaque agent (fait, en cours, reste à faire) ;
- `memoire/decisions/`, `memoire/pieges/` : une note par sujet, avec un en-tête (agent, IA, date,
  statut) et des liens `[[...]]`, ouvrable dans Obsidian.

Les agents écrivent par l'outil MCP `noter` (le serveur écrit le fichier : un agent ne peut ni
effacer ni réécrire la mémoire des autres) et lisent par `memoire`. Polyagent ajoute lui-même au
carnet de l'agent chaque compte rendu, passation et bascule. Au lancement, `agent.md` donne le
chemin de la mémoire à toute IA, quel que soit son moteur. Un `AGENTS.md` n'est jamais écrit dans
le dépôt du projet sans l'accord de la personne.

## Mise en œuvre, une PR par étape

1. Moteur Codex complet : réglage par rôle, outils MCP des chefs, état par `notify`, IA de
   l'agent gardée et reprise.
2. Mémoire de projet : `memoire/`, outils `noter` et `memoire`, carnet écrit par Polyagent.
3. Bascule : phrases de limite (Claude Code, Codex), passation écrite par Polyagent, secours par
   rôle, bouton « Changer d'IA », outil `changer_ia`.
4. Moteur OpenCode (modèles d'OpenAI, de Google, locaux par Ollama).

## Conséquences

- Un quota épuisé n'arrête plus le projet quand une autre IA est disponible.
- La qualité dépend de l'IA de secours : la personne choisit l'ordre par rôle, et peut garder
  Claude Code seul pour les chefs.
- Les jetons ne sont mesurés que pour Claude Code ; une bascule vers Codex sort l'agent du suivi
  des coûts tant qu'un relevé n'existe pas pour Codex.
- La passation écrite par Polyagent est moins riche que celle de l'IA ; la mémoire de projet
  comble l'écart si les agents y écrivent au fil du travail.
- Les phrases de limite changent avec les versions des outils : elles sont dans l'adaptateur, avec
  un test par phrase connue.
