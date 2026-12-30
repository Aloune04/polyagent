# 0091. Claude Code dit lui-même quand sa session est prête

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0048 (état des agents par les hooks)

## Contexte

Avant d'écrire sa consigne à une IA, Polyagent attend que son terminal se taise après le lancement.
Avec Claude Code, cela échouait deux fois, et la consigne partait au bout du délai de 120 secondes :

- au lancement, quand l'écran d'accueil est animé : le terminal ne se tait jamais ;
- après `/clear` : les hooks disent déjà « au repos » et rien de nouveau n'arrive. Comme le contexte
  restait « en train de se vider » pendant ce temps, une nouvelle tâche était refusée.

## Décision

- Polyagent déclare aussi le hook `SessionStart`. Il n'accepte pas l'envoi HTTP : un petit script
  (`mcp/claude-start.mjs`), lancé sans shell, transmet la seule raison du départ.
- Au lancement, à la reprise et après `/clear`, l'agent est au repos 1,5 s après ce signal, quoi que
  le terminal dessine. Une compaction, au milieu d'un tour, ne change rien.
- Jusqu'au premier message, l'écran est encore relu régulièrement : un menu posé au départ est
  toujours signalé, et reste ouvert jusqu'à sa réponse. Aucune consigne n'est tapée dedans.

## Conséquences

- Sans ce signal (autre IA, Claude Code lancé avant la mise à jour), rien ne change : le terminal
  dit l'état, et la consigne part au plus tard après 120 secondes.
