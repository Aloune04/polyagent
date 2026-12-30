# 0069. Des IA ajoutées par la personne, des modèles choisis par les chefs

- Statut : acceptée (2026-12-15), en cours : étape 1 faite (liste « Mes IA »)
- Date : 2026-12-15
- Remplace en partie : ADR-0068 (IA de chaque rôle), ADR-0036 (fournisseurs de Claude Code),
  ADR-0040 (table des modèles par difficulté)
- Garde : ADR-0068 (bascule sans rien perdre, mémoire de projet), ADR-0057 de mon_projet
  (données sensibles vers une clé maîtrisée)

## Contexte

À l'usage, Réglages > IA ne convient pas à la personne :

- Les IA se règlent à trois endroits : l'état de Claude Code, Codex et OpenCode (rien à saisir,
  seulement ce qui est installé), « IA par rôle » (une liste pour chacun des rôles, longue), et
  les fournisseurs de Claude Code (DeepSeek, Kimi, GLM, Ollama), chacun avec sa clé.
- Une clé API pour Claude ou pour Codex ne peut pas être donnée : seuls les abonnements connectés
  dans un terminal (`claude`, `codex login`) sont pris.
- Le modèle de chaque difficulté est une table de noms (`haiku`, `sonnet`, `opus`) : elle ne
  connaît que Claude, alors qu'un agent peut tourner sous Codex ou OpenCode.

La personne veut ajouter ses IA une à une, autant qu'elle veut (« ajouter une IA » : Claude,
avec sa clé ou son abonnement ; Codex, avec sa clé ; etc.), sans régler de modèle par défaut :
ce sont les chefs qui choisissent l'IA et le modèle de chaque agent, selon la difficulté de la
tâche.

Elle demande aussi quand un modèle de pointe, très cher (comme Fable), se justifie. Réponse
retenue : presque jamais pour du code courant ; pour une décision d'architecture sur plusieurs
modules, un bug qui résiste après escalade, une relecture de sécurité sur du code sensible, un
raisonnement juridique difficile, un gros refactoring.

## Décision

### Une liste « Mes IA »

- Réglages > IA montre une seule liste, vide au départ, et un bouton **Ajouter une IA**. Chaque
  ligne est une IA utilisable par les agents :
  - Claude : abonnement (connecté par `claude`) ou clé API Anthropic ;
  - Codex : abonnement ChatGPT (`codex login`) ou clé API OpenAI ;
  - DeepSeek, Kimi, GLM : clé API, servis par Claude Code (ADR-0036, inchangé dessous) ;
  - Ollama : sur ce PC ou à une adresse, sans clé ;
  - OpenCode : ses fournisseurs connectés (`opencode auth login`), ou une clé donnée ici.
- Une IA peut être ajoutée plusieurs fois (deux comptes Claude, par exemple), avec un nom.
- Polyagent sait quel outil lancer derrière chaque ligne (Claude Code, Codex, OpenCode) et avec
  quelles variables (clé, adresse) : la personne ne choisit jamais un « moteur ».
- Les clés vont dans le trousseau (comme le jeton GitHub), ne sont jamais renvoyées à la page ni
  écrites dans un fichier du projet ; seuls leurs derniers caractères sont montrés. Elles sont
  données au terminal de l'agent par ses variables d'environnement, jamais tapées.
- À l'ajout, Polyagent vérifie l'IA (programme installé, clé acceptée, modèles lus) et
  dit ce qui manque. Une IA peut être mise en pause ou retirée ; un agent qui l'utilise est
  basculé sur une autre (ADR-0068).
- L'ordre de la liste est l'ordre de secours : une IA à court de quota passe la main à la suivante.
- Au premier lancement après cette décision, la liste est remplie d'après l'existant (Claude Code
  installé, Codex connecté, fournisseurs avec clé) : rien n'est perdu ni à ressaisir.

### Les chefs choisissent l'IA et le modèle

- Il n'y a plus d'« IA par rôle » ni de table de noms de modèles à tenir à la main.
- Polyagent range les modèles des IA ajoutées en quatre niveaux (rapide et économique,
  équilibré, fort, le plus fort) d'après leur famille et leur tarif connu (Réglages > Coûts), et
  en déduit une grille par défaut : difficulté 1 vers le niveau 1, et ainsi de suite.
- Le chef qui crée un agent donne la difficulté (ADR-0040, inchangé) ; l'IA et le modèle viennent
  de la grille. Il peut en choisir d'autres parmi les IA ajoutées, avec une phrase qui dit
  pourquoi, notée sur l'agent et dans sa mémoire.
- Un modèle de pointe (au-dessus du niveau 4, comme Fable) n'est jamais dans la grille. Il n'est
  pris que par l'escalade d'un agent bloqué au niveau 4 (ADR-0005), ou par un choix justifié du
  chef, et seulement si le budget du jour le permet. La fiche des chefs dit quand il se justifie
  (liste du contexte).
- Le budget du jour (ADR-0026) reste le plafond : passé 100 %, plus de niveau 4 ni de pointe sans
  le « oui » de la personne.
- La personne est tenue au courant des choix coûteux, par le directeur (sinon par une
  notification, quand l'onglet Direction n'est pas ouvert) :
  - **prévenue** quand un chef prend un modèle plus fort que la grille, et pour tout niveau 4
    choisi hors grille : le directeur le lui dit, avec l'agent, le modèle et la raison du chef ;
  - **sa permission demandée** pour un modèle de pointe, et pour tout choix au-delà du budget du
    jour : l'agent attend son « oui » (comme les écritures Jira, ADR-0057), et sans réponse il
    part avec le modèle de la grille. L'escalade automatique vers un modèle de pointe passe par la
    même demande.
- La grille reste modifiable, repliée sous « Avancé ».

### Une restriction pour les données sensibles

- Un projet, ou un rôle dans un projet, peut être limité à certaines IA de la liste (« ce projet
  n'utilise que Claude par clé maîtrisée », « le rôle juriste n'utilise que l'IA locale »). Ni le
  choix d'un chef, ni l'escalade, ni la bascule sur limite n'en sortent : sans IA permise
  disponible, l'agent attend et la personne est prévenue.
- C'est ce qui remplace « IA par rôle » ; il est vide par défaut.

## Mise en œuvre, une PR par étape

1. La liste « Mes IA » : ajout, clé au trousseau, vérification, ordre, pause, retrait, reprise de
   l'existant. Les agents la lisent pour leur lancement et leur bascule.
2. La grille par niveaux tirée des IA ajoutées, le choix par les chefs (`creer_agent` : IA et
   modèle facultatifs, raison), le modèle de pointe et le budget, l'avis et la permission de la
   personne par le directeur.
3. La restriction par projet et par rôle.
4. Retrait des anciens écrans (IA par rôle, table des modèles par difficulté, onglet des
   fournisseurs), une fois les trois premières en place.

## Conséquences

- La personne ne règle plus que ses IA et, si elle le veut, des restrictions ; le reste vient des
  chefs, dans le budget.
- Un chef peut se tromper de niveau : l'escalade et le budget le rattrapent, et sa raison écrite
  permet de le voir.
- Les jetons de Codex et d'OpenCode ne sont toujours pas comptés (ADR-0068) : leur coût dans le
  budget reste une estimation tant qu'ils ne le sont pas.
- Une clé API se paie à l'usage, en plus des abonnements : Réglages > Coûts doit séparer ce qui
  est payé par clé de ce qui est compris dans un abonnement.
