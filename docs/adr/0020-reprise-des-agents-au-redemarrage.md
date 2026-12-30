# 0020. Les agents reprennent leur conversation au redémarrage

- Statut : acceptée
- Date : 2026-10-09
- Modifiée par : ADR 0060 (au lancement, l’écran d’accueil choisit quels agents reprennent)

## Contexte

Au redémarrage du serveur, ou quand on rouvre un projet, les agents revenaient avec leurs
fichiers, leur branche et leur historique, mais leur terminal était un shell vide. Il fallait
relancer l'IA à la main dans chaque terminal, et une IA relancée à la main perdait ses outils
(serveur MCP des chefs, options ajoutées par Polyagent). Taper `claude -r` dans « + Terminal »
ne marchait pas non plus : ce terminal s'ouvre dans le dossier du projet, alors que chaque agent
a sa conversation dans son propre worktree.

## Décision

- À la restauration, Polyagent retape dans le terminal de chaque agent la commande enregistrée
  à sa création (même IA, même modèle, mêmes outils).
- Pour Claude Code, si une conversation existe pour le dossier de l'agent, la commande reçoit
  `--continue` : l'IA reprend sa dernière conversation et n'est pas briefée à nouveau. Claude
  Code range ses conversations dans `~/.claude/projects/<dossier>/` (ou sous
  `CLAUDE_CONFIG_DIR`), le dossier étant le chemin où tout caractère autre qu'une lettre ou un
  chiffre devient `-` ; la casse est ignorée (lettre de lecteur sous Windows).
- Sans conversation, et pour les autres IA (Codex, Gemini, Aider…), l'IA repart de zéro et
  reçoit à nouveau son rôle et sa tâche.
- L'agent factice n'est pas relancé : il rejouerait ses modifications.

## Conséquences

- Plus rien à taper au retour sur un projet : chaque agent Claude Code continue là où il en
  était, avec ses outils.
- Une conversation est reprise même si elle date : c'est la plus récente du dossier.
- Si Claude Code change sa façon de ranger les conversations, la reprise ne trouve plus rien et
  l'agent repart de zéro avec son rôle et sa tâche : rien ne casse, mais le contexte est perdu.
- Les IA autres que Claude Code perdent leur conversation, comme avant.
