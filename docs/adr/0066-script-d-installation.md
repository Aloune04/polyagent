# 0066. Un script d'installation, avant une application de bureau

- Statut : acceptée, faite (2026-12-08)
- Date : 2026-12-08
- Prépare : la roadmap, « Installeur » (application de bureau, Electron ou Tauri, à trancher)

## Contexte

Installer Polyagent sur un PC neuf demandait sept à dix étapes à la main : Node 22, git, pnpm
(corepack, droits de PowerShell sous Windows), sous Linux un compilateur pour `node-pty` (pas de
binaire prêt pour Linux), `pnpm install`, Claude Code, puis `pnpm demarrer` dans un terminal.
Chacune peut rater (Node trop ancien, dossier hors du PATH, outil manquant), et une personne qui
ne connaît pas Node s'arrête là.

Une application de bureau (`.exe`, `.dmg`) est l'étape d'après : plusieurs jours, et un choix
Electron ou Tauri encore ouvert. Le dépôt est privé : une commande `curl … | bash` ne peut pas
télécharger le script sans connexion à GitHub.

## Décision

- **Le script est dans le dépôt** : on clone (avec sa connexion GitHub), puis on lance
  `installer.cmd` (double-clic, Windows) ou `./installer.sh` (Linux, macOS).
- **Il installe ce qui manque, sans droits d'administrateur sauf pour le compilateur Linux** :
  - Node 22 portable (dernière 22.x de nodejs.org) dans `%LOCALAPPDATA%\Polyagent\node` ou
    `~/.polyagent/node`, seulement si le PC n'a pas déjà Node 22 ou plus ;
  - pnpm par corepack, dans `…\Polyagent\bin` ou `~/.polyagent/bin`, à la version de
    `packageManager` ;
  - sous Linux, `build-essential` et `python3` (ou l'équivalent de dnf, pacman, zypper) avec
    `sudo`, après un « oui » ;
  - `pnpm install --frozen-lockfile` ;
  - Claude Code par son installateur officiel, après un « oui » (`--sans-claude` le saute).
- **Un raccourci « Polyagent »** : bureau et menu Démarrer sous Windows (icône de la page), menu
  des applications et bureau sous Linux, `Polyagent.command` sur le bureau macOS. Il lance
  `scripts/lancer.cmd` ou `scripts/lancer.sh`, qui mettent ce Node et ce pnpm devant le PATH puis
  font `pnpm demarrer` : la page s'ouvre sur l'écran d'accueil (ADR-0060).
- **Relançable** : ce qui est déjà là est gardé. `--oui` (`-Oui`) répond oui à tout, pour les
  essais. `POLYAGENT_INSTALL_HOME` change le dossier de Node et pnpm.
- Les fichiers `.cmd` sont en CRLF (`.gitattributes`), `installer.ps1` en UTF-8 avec BOM (Windows
  PowerShell 5.1 lit sinon les accents en ANSI).

## Essais

- Windows 11, clone neuf, PATH sans Node : 27 s, Node téléchargé, raccourci créé ; le lanceur
  démarre le serveur avec ce Node, écran d'accueil servi.
- Ubuntu 24.04 vide dans Docker (git et curl seulement), utilisateur avec `sudo` : 345 s, surtout
  `apt` ; `node-pty` compilé, le lanceur démarre le serveur, écran d'accueil servi.
- Un vrai PC Linux (décembre 2026), clone neuf : installation complète, raccourci du bureau,
  agents qui démarrent. Il a fait trouver le blocage sur la phrase de passe SSH et le Node de nvm
  absent du raccourci (ADR-0067).
- Pas essayés : macOS, l'installation de Claude Code par le script, Fedora et Arch.

## Conséquences

- Une installation en deux gestes (clone, double-clic), puis un raccourci.
- Le script ne met pas Polyagent à jour : `git pull` puis le relancer (il refait `pnpm install`).
- Une fois le dépôt public, le même script pourra être lancé par une seule commande qui clone
  aussi. L'application de bureau reste à décider.

## Note (2026-12-11)

Le dépôt passe sous licence MIT, mais reste privé pour le moment. Une fois public, le clonage ne
demandera plus de connexion à GitHub, et un `curl … | bash` redeviendra possible.
Le script reste dans le dépôt ; le reste de la décision tient.
