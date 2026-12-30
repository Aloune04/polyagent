# 0017. Équipes juridique et innovation, sources OpenLegi

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Les équipes dev, design et marketing produisent le code et la communication, mais personne ne
vérifie leur conformité : données personnelles et sensibles (RGPD), système d'IA (règlement
européen sur l'IA), licences des dépendances, règles de la publicité et de la prospection. Une
IA qui cite des articles de loi de mémoire se trompe souvent. La personne qui pilote veut
aussi une équipe de recherche et d'innovation qui critique le projet, fait la veille
technologique, propose des innovations et renforce les compétences de chaque rôle.

## Décision

- Deux équipes de plus, sur le modèle des autres (un chef d'équipe outillé par le serveur MCP
  de Polyagent, des rôles en fichiers Markdown) :
  - juridique (`chef-juridique`, `dpo`, `juriste-ia`, `juriste-licences`,
    `juriste-marketing`) : ses agents écrivent des avis dans `docs/juridique/`, ne modifient
    pas le code et donnent un feu vert ou rouge ; le DPO répond des données personnelles et
    sensibles ;
  - recherche et innovation (`chef-innovation`, `veilleur`, `critique`, `innovateur`,
    `coach-competences`) : rapports dans `docs/innovation/`, un prototype seulement sur
    demande et sur sa branche. Le coach de compétences reçoit une copie des fiches de rôle et
    d'équipe en usage (`roles-actuels: oui` dans son fichier ; copie dans
    `.polyagent/roles-actuels/`, jamais commitée) et propose des fiches renforcées dans
    `.polyagent/roles/` et des skills dans `.claude/skills/` : elles ne s'appliquent que si la
    personne qui pilote fusionne sa branche.
- Les juristes lisent les textes par les serveurs MCP d'OpenLegi (Légifrance, EUR-Lex) : un
  champ `mcp:` du fichier de rôle liste les sources (`legifrance`, `eurlex`, `rne`, `bodacc`,
  `bofip`). Avec Claude Code, Polyagent écrit une configuration MCP par agent (serveurs HTTP
  `https://mcp.openlegi.fr/<source>/mcp`, jeton en en-tête `Authorization: Bearer`) et autorise
  leurs outils sans question. Leurs consignes interdisent de citer un article sans l'avoir
  vérifié par ces outils ; sans jeton, chaque référence est marquée « à vérifier ».
- Le jeton OpenLegi se règle dans « Réglages », onglet OpenLegi, comme celui de GitHub
  (`.workspaces/reglages.json`, vérifié à l'enregistrement, jamais renvoyé en entier) ;
  `OPENLEGI_TOKEN` sert quand aucun n'est enregistré.
- Un champ `autoriser:` permet à un rôle d'utiliser sans question la recherche et la lecture
  web (`WebSearch`, `WebFetch`) : le veilleur, l'innovateur et le coach. Rien d'autre n'est accepté, pour
  qu'un rôle venu d'un dépôt cloné ne puisse pas s'accorder plus de droits.
- Le chef de projet appelle l'innovation quand on lui demande des idées ou quand la suite est
  floue, et le juridique dès le plan (données, IA, licences, communication) puis avant la
  fusion. Ces cas ne sont plus écrits dans sa fiche : chaque équipe les déclare dans son
  JSON (`quand`, et `apres` pour les équipes à finir avant), et l'outil `equipes` les donne.

## Conséquences

- Le jeton OpenLegi est aussi écrit dans la configuration MCP de chaque juriste
  (`.workspaces/…/state/mcp/<agent>.json`, lisible par son propriétaire seulement, supprimée
  avec l'agent) : une IA du même compte peut le lire, comme celui de GitHub.
- Ces serveurs ne sont branchés qu'avec Claude Code ; un juriste lancé avec une autre IA
  travaille sans eux.
- Les avis restent une aide à la conformité, pas un conseil juridique : les consignes demandent
  de signaler ce qui relève d'un professionnel.
- Avec cinq équipes, le chef de projet et ses chefs peuvent occuper six terminaux : monter
  `MAX_TERMINALS` si toutes sont choisies.
