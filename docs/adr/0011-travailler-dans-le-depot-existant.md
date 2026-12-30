# 0011. Travailler directement dans un dépôt existant

- Statut : acceptée
- Date : 2026-10-08
- Complétée par : ADR 0042 (vérifications du backend), ADR 0044 (intégration continue), ADR 0047 (explorateur), proposées

## Contexte

Jusqu'ici, l'IDE copiait un modèle (`templates/demo-app`) dans `.workspaces/project`, sans
historique, et ce dossier devait être lui-même une application web npm. Pour travailler sur un
vrai projet, cela ne suffit pas : son historique et son dépôt GitHub
doivent être gardés, et le front n'est qu'un dossier (`frontend/`) à côté d'un backend Java.

## Décision

Avec `MULTI_IDE_PROJECT=<dossier>`, l'IDE utilise ce dépôt tel quel comme projet de base :
pas de copie, ses branches, son historique et son `origin` sont repris. La branche de base est
celle où se trouve le dépôt au lancement (ou `MULTI_IDE_BRANCH`). Les worktrees des agents et
l'état de l'IDE restent hors du dépôt, dans `.workspaces/depots/<nom>/`.

Le dossier de l'application web est trouvé seul (`MULTI_IDE_APP` pour le forcer) : le dépôt
lui-même s'il a un script `build`, sinon le premier sous-dossier qui en a un, en essayant
d'abord `frontend`, `front`, `client`, `web`, `app`. Build, aperçu, schéma, éditeur et replay
portent sur ce dossier ; le terminal de l'agent s'ouvre à la racine du dépôt.

Les commits faits par l'IDE prennent l'identité git du dépôt. À la fusion, la branche de base
avance par fast-forward : si elle est extraite dans le dossier du dépôt, ses fichiers suivent ;
sinon seule la branche bouge.

## Conséquences

- On travaille sur son vrai projet, et le push envoie `main` sur son vrai GitHub.
- Les agents voient tout le dépôt (backend, `CLAUDE.md`, ADR), mais l'IDE ne compile que le
  front : un backend cassé n'est pas détecté par le badge de build.
- L'IDE crée des branches `agent/*` et des refs `refs/multi-ide/history/*` dans le dépôt. Elles
  ne sont pas poussées.
- L'aperçu intégré est isolé (bac à sable) et ne peut pas joindre le backend ; « Ouvrir dans un
  onglet » ouvre le serveur Vite de l'agent, dont le proxy `/api` atteint le backend local.
- Un projet dont la config Vite utilise une base absolue (`/`) ne s'affiche pas dans l'aperçu
  « dernière version construite » ni dans le replay ; l'aperçu live n'est pas touché.
