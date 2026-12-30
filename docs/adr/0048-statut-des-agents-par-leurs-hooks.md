# 0048. L'état d'un agent donné par les hooks de son IA

- Statut : acceptée pour Claude Code (Codex reste à faire, voir plus bas)
- Date : 2026-11-14
- Complète : ADR 0013 (activité lue dans le terminal), ADR 0031 (veille des terminaux)

## Contexte

Polyagent devine l'état d'une IA en lisant son terminal (ADR 0013) : `working` tant qu'il écrit,
puis, après 1,5 s de silence, `waiting` si la sortie finit par une question connue, `idle`
sinon. La spécification le donne comme limite (§7) : une question posée autrement que les formes
connues n'allume pas le rouge, et une longue réflexion silencieuse ressemble à un repos.

Or tout ce qui vient ensuite repose sur cet état : trier les agents selon ce qui demande la
personne, la notifier sur son téléphone, surveiller les équipes métier, ne pas endormir un agent
qui travaille. Un état deviné rend chacune de ces fonctions fausse de temps en temps.

Claude Code sait dire lui-même où il en est par ses **hooks** : à certains moments, il envoie un
JSON (`session_id`, `hook_event_name`…) à une commande ou, en `POST`, à une adresse HTTP. Orca
s'en sert pour le même besoin (réglage « Hooks de statut des agents »).

## Décision

- **Claude Code.** Au lancement d'un agent dont la commande commence par `claude`, Polyagent
  écrit un fichier de réglages propre à cet agent (`hooks/<agent>.json` dans le dossier d'état, à
  côté de sa configuration MCP) et le passe par `--settings`. Il y déclare cinq **hooks HTTP**
  vers `POST /api/agents/<id>/etat?projet=<projet>` de l'API locale :

  | Hook                                    | État Polyagent           | Sens                                       |
  | --------------------------------------- | ------------------------ | ------------------------------------------ |
  | `UserPromptSubmit`                      | `working`                | un message vient d'arriver                 |
  | `PreToolUse`, `PostToolUse`             | `working`                | il agit, ou reprend après une autorisation |
  | `Notification` (autorisation, question) | `waiting`                | il attend la personne                      |
  | `Stop`                                  | `idle`, ou `waiting` (1) | il a fini son tour                         |

  (1) `waiting` quand son tour finit sur une question que le terminal reconnaît.

- **Un hook HTTP plutôt qu'un script** : Claude Code envoie lui-même le JSON, sans programme
  intermédiaire. Délai de 2 s ; un hook en échec ou sans réponse ne bloque jamais l'IA (erreur
  non bloquante pour Claude Code). L'API répond `204` sans corps, ce que Claude Code attend.
- **Notifications retenues** : `permission_prompt`, `elicitation_dialog`,
  `elicitation_url_dialog`. Les autres (`idle_prompt`, `auth_success`…) ne changent rien.
- **Les mêmes trois états.** `working`, `waiting` et `idle` ne changent pas : la frise, la veille
  et l'interface restent telles quelles. Seule la source change.
- **Le hook dit quand, le terminal dit quoi.** Dès son premier hook, l'état d'un agent vient des
  hooks : la sortie du terminal ne le fait plus passer à `working`. Le terminal reste lu pour le
  **texte** de la question et de son menu (réponse par défaut, ADR 0046 ; mode auto, ADR 0038).
  Une question dans une forme que le terminal ne connaît pas attend quand même, avec le message
  du hook (« Claude needs your permission to use Bash »).
- **Un menu connu qui disparaît** du terminal a reçu sa réponse : l'agent repasse à `working`
  sans attendre le hook suivant. Une forme inconnue attend le hook suivant.
- **Filet** : 60 s sans hook ni sortie alors qu'il travaille (une réponse arrêtée par Échap, qui
  n'envoie pas `Stop`) ramènent à la lecture du terminal. Claude Code redessine son indicateur
  tant qu'il travaille, donc ce silence ne vient pas d'un travail en cours.
- **Les hooks du projet ne sont pas touchés.** Vérifié sur Claude Code 2.1.325 : les hooks de
  `--settings` s'ajoutent à ceux du `.claude/settings.json` du dépôt, et les deux se déclenchent.
- **Gemini CLI, Aider et les autres** gardent la lecture du terminal.

## Ce qui n'est pas fait

- **Codex.** Son réglage `notify` lance un programme à la fin de chaque tour
  (`agent-turn-complete`) ; il demande un petit script, puisque `notify` n'envoie pas en HTTP. À
  faire dans une suite.
- **Les agents déjà créés** gardent leur commande d'origine, sans `--settings` : ils restent sur
  la lecture du terminal jusqu'à leur remplacement.

## Conséquences

- La pastille rouge, le tri des agents et les futures notifications deviennent sûrs pour Claude
  Code, qui fait l'essentiel du travail (chefs compris).
- Un agent qui réfléchit en silence n'est plus pris pour un agent au repos.
- Un fichier de réglages de plus par agent, effacé avec lui comme sa configuration MCP.
- Les autres IA restent sur l'état deviné : la limite de la spécification (§7) ne disparaît que
  pour Claude Code.
