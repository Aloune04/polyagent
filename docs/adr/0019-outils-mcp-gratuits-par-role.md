# 0019. Outils MCP gratuits donnés par rôle

- Statut : acceptée
- Date : 2026-10-09

## Contexte

Les agents n'avaient que les outils de base de leur IA, plus OpenLegi pour le juridique
(ADR-0017). Ils inventaient parfois une API de bibliothèque, ne pouvaient pas ouvrir l'aperçu
dans un navigateur, ni mesurer l'accessibilité, ni vérifier une dépendance. Une recherche du
2026-10-09 (`outils-mcp-par-role.md` dans les fichiers du projet) a comparé les serveurs MCP,
plugins et skills disponibles. Le 2026-10-09, la personne qui pilote a choisi le « lot
gratuit » : rien de payant, rien qui demande un compte pour commencer.

## Décision

- Polyagent tient une liste fermée de serveurs MCP gratuits (`packages/server/src/outils.ts`) :
  - Context7 : documentation à jour des bibliothèques ;
  - Playwright : un navigateur à piloter ;
  - Chrome DevTools : audit Lighthouse, performance ;
  - axe (`a11y-mcp`) : accessibilité ;
  - Semgrep : analyse de sécurité ;
  - Socket : sécurité et licence des dépendances ;
  - arXiv : articles scientifiques ;
  - Exa : recherche web.
- Une fiche de rôle les demande par la ligne `mcp:`, comme les sources OpenLegi. Un nom hors
  de la liste est ignoré : une fiche de projet ne peut pas lancer n'importe quel programme.
- Les serveurs locaux ont une version fixée, lancée par `npx` (Node) ou `uvx` (uv). Sous
  Windows, `npx` passe par `cmd /c`. Si le programme manque, le serveur est laissé de côté et
  l'agent le dit dans son compte rendu.
- Chaque agent n'a que les serveurs de son rôle, autorisés sans confirmation
  (`--allowedTools mcp__<serveur>`). Ses consignes (`agent.md`) disent à quoi sert chacun et
  donnent l'adresse de l'aperçu de sa branche.
- Les clés facultatives (`CONTEXT7_API_KEY`, `EXA_API_KEY`) ne sont lues que dans
  l'environnement du serveur et ne sont jamais affichées.
- Les skills de Polyagent (`packages/server/skills/`) sont copiées dans `.claude/skills/` du
  worktree, hors git, pour les rôles qui les demandent (`skills:`). Première skill :
  `verifier-citations-juridiques`, pour l'équipe juridique, qui s'appuie sur OpenLegi.
- Polyagent n'installe pas de plugins Claude Code. L'onglet « Outils » des réglages liste les
  plugins conseillés (code-review, security-guidance, frontend-design, LSP…) avec la commande
  à lancer une fois.

## Conséquences

- La première utilisation d'un serveur local le télécharge par `npx` ou `uvx` : le démarrage
  de l'outil prend alors quelques dizaines de secondes.
- Les outils de navigateur lancent Chromium sans fenêtre, un profil isolé par agent.
- Semgrep contacte semgrep.dev au démarrage ; il n'a pas pu être essayé hors réseau. Les
  autres serveurs locaux ont été démarrés et ont listé leurs outils.
- Socket peut demander une connexion la première fois (`/mcp` dans le terminal de l'agent).
- Ajouter un outil payant reste une décision à part, avec une ADR.
