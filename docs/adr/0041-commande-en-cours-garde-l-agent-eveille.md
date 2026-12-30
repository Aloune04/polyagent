# 0041. Une commande en cours garde son agent éveillé

- Statut : acceptée
- Date : 2026-11-12
- Modifie : ADR 0033 (veille au bout de 2 minutes)

## Contexte

Un agent au repos depuis 2 minutes ferme son terminal (ADR 0033). « Au repos » se lit dans la
sortie du terminal (ADR 0013) : une IA qui a lancé une commande longue et attend sa fin ne dit
plus rien, donc elle passe pour inactive.

Constaté le 5 novembre 2026 sur un agent back-end d'un vrai projet : l'agent lance `mvn verify`,
reste silencieux 2 minutes, sa veille ferme le terminal et tue la commande. Il se réveille en
attendant des tests qui ne tournent plus, et des conteneurs `postgres` et `testcontainers/ryuk`
restent dans Docker. Rien ne prévenait ni le chef ni la personne.

## Décision

- Avant d'endormir un agent, Polyagent regarde les processus que son terminal fait tourner. S'il
  en reste un que l'IA a lancé pour son travail, l'agent **n'est pas endormi**.
- **Ce qui compte comme une commande** (`processes.ts`) : un processus lancé par l'IA elle-même,
  après la première ligne que Polyagent lui a tapée. Ce que l'IA a lancé avant est à elle (ses
  serveurs MCP). Ce qu'un serveur MCP lance plus tard (le navigateur de Playwright) ne compte
  pas : sinon un agent qui s'en est servi ne dormirait plus jamais. L'IA se reconnaît à son nom
  (`claude`) sous ses lanceurs (`cmd`, `node`) ; à défaut, c'est le bout de la chaîne de
  programmes uniques sous le shell.
- La liste des processus vient de PowerShell sous Windows et de `ps` ailleurs, lue une fois pour
  tous les terminaux et gardée 5 secondes.
- La règle vaut aussi à la limite de terminaux (ADR 0031) : un agent dont une commande tourne ne
  cède pas sa place. Celui qui attend reste en file d'attente.
- Au bout de 30 minutes (réglable) de commande sans sortie, l'agent reste éveillé mais son chef
  est prévenu une fois : « <agent> : une commande tourne depuis 30 min ». Rien n'est tué.
- Quand une commande est quand même interrompue (arrêt de Polyagent, « Fermer », veille forcée),
  Polyagent l'écrit dans l'historique de l'agent, le dit à son chef, et le dit à l'agent à son
  réveil : « Commande interrompue par la veille : <commande>. Relance-la si besoin. »
- Les conteneurs qu'une commande a lancés ne sont pas des processus du terminal : Polyagent ne
  les arrête pas. Le message d'interruption le rappelle.
- L'ADR 0031 parle encore de 10 minutes pour les onglets en arrière-plan : la valeur en vigueur
  est celle de l'ADR 0033, 2 minutes partout.

## Conséquences

- Une commande longue (tests d'intégration, build Maven) va au bout. C'est la condition pour
  travailler sur un backend.
- L'IA d'un agent qui attend garde sa mémoire (300 à 500 Mo) pendant la commande : avec plusieurs
  commandes longues en même temps, la limite de terminaux est atteinte plus tôt.
- La règle a été écrite d'après l'arbre réel d'un Claude Code sous Windows (12 novembre 2026) :
  `claude.exe` lance un `bash.exe` par commande, qui vit tant que la commande tourne, et ne garde
  aucun shell entre deux commandes. Elle reste à observer sous Linux et avec une autre IA.
- Une commande faite seulement de commandes internes du shell lancées par un serveur MCP n'est
  pas vue ; une commande lancée par l'IA avant sa première ligne non plus (20 secondes après son
  démarrage quand sa tâche est venue avec sa commande).

## Ce qui n'est pas fait

- L'arrêt de Polyagent et le bouton « Fermer » d'un agent coupent encore une commande sans le
  dire : seule la mise en veille le dit.
- Un projet dont tous les agents attendent une commande compte toujours comme « à l'arrêt »
  (ADR 0030) : le directeur peut être prévenu à tort.
