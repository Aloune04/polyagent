# 0086. Messages du serveur, rôles et voix en anglais

- Statut : acceptée
- Date : 2026-12-23
- Complète : ADR 0084 (interface en anglais), 0070 et 0071 (voix)

## Contexte

L'interface existe en anglais, mais les erreurs, les rôles, les annonces et la voix restaient en
français. Un même serveur parle à plusieurs appareils, chacun avec sa langue, et aux agents, dont
les consignes sont en français.

## Décision

- **Le serveur continue de parler français.** La page traduit ce qu'il dit à l'entrée
  (`packages/client/src/lib/serverText.ts`) : réponses de l'API et messages reçus en direct, pour une
  liste courte de champs (`error`, `message`, `reason`, `label`…). Les textes à trous se
  reconnaissent par leur gabarit : `« {1} a déjà un chef de projet »`.
- Les traductions sont dans `packages/client/src/i18n/en-serveur/`. `pnpm lint` relève les textes du
  serveur (`scripts/textes-serveur.mjs`) et refuse celui qui n'a pas son anglais, ou l'anglais d'un
  texte que le serveur ne dit plus.
- **Voix** : reconnaissance et lecture dans la langue de la page. Une commande en anglais
  (« Merge agent 2 », « Tell the tester to… ») est mise dans la commande française correspondante
  (`voice-english.ts`), pour garder une seule série de règles et de confirmations. Piper ne parle que
  français : en anglais, c'est le navigateur qui lit, ou OpenAI.
- **Agents** : la page dit sa langue (en-tête `X-Polyagent-Langue`). Quand c'est l'anglais, les
  consignes des agents créés ensuite, et ce qui est dit au directeur à la voix, demandent d'écrire à
  la personne en anglais.

## Conséquences

- Un nouveau texte du serveur affiché dans la page reçoit son anglais dans la même PR.
- Restent en français : les consignes et fiches de rôle données aux agents, les messages tapés dans
  leurs terminaux, la documentation de départ d'un projet, les messages de git et des IA elles-mêmes.
- Les agents déjà lancés gardent la langue de leurs consignes. La langue retenue est celle de la
  dernière page utilisée.
