# Décisions d'architecture (ADR)

Chaque fichier explique une décision : le contexte, ce qui a été choisi, et ce que ça implique.
Une décision n'est jamais réécrite : si elle change, une nouvelle ADR la remplace et l'ancienne
passe au statut « remplacée ».

| N°                                                                        | Décision                                                                         | Statut                      |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | --------------------------- |
| [0001](0001-node-react-vite.md)                                           | Node.js + React + Vite en monorepo pnpm                                          | Acceptée                    |
| [0002](0002-un-agent-un-worktree.md)                                      | Un agent = un worktree git = une branche = un terminal                           | Acceptée                    |
| [0003](0003-build-sur-copie.md)                                           | Build sur une copie figée, aperçu des builds réussis                             | Acceptée                    |
| [0004](0004-source-du-schema.md)                                          | Schéma tiré des imports et d'`architecture.json`                                 | Acceptée                    |
| [0005](0005-erreurs-tapees-dans-le-terminal.md)                           | Erreurs renvoyées en les tapant dans le terminal                                 | Acceptée                    |
| [0006](0006-fusion-par-fast-forward.md)                                   | Fusion de `main` dans l'agent, puis fast-forward                                 | Acceptée                    |
| [0007](0007-historique-en-refs-git.md)                                    | Historique stocké en commits sur des refs git privées                            | Acceptée                    |
| [0008](0008-monaco-plutot-que-theia.md)                                   | Monaco intégré plutôt que migration vers Theia                                   | Acceptée                    |
| [0009](0009-voix-par-regles.md)                                           | Commandes vocales interprétées par des règles                                    | Acceptée                    |
| [0010](0010-ecoute-locale.md)                                             | Serveur local uniquement, sur `127.0.0.1`                                        | Acceptée                    |
| [0011](0011-travailler-dans-le-depot-existant.md)                         | Travailler directement dans un dépôt existant                                    | Acceptée                    |
| [0012](0012-mot-d-eveil-dans-le-navigateur.md)                            | Mot d'éveil « Dis Polyagent » par le navigateur                                  | Acceptée                    |
| [0013](0013-activite-lue-dans-le-terminal.md)                             | Activité de l'IA lue dans la sortie de son terminal                              | Acceptée                    |
| [0014](0014-roles-et-chef-de-projet.md)                                   | Rôles en fichiers, chef de projet outillé par MCP                                | Acceptée                    |
| [0015](0015-un-chef-par-equipe.md)                                        | Un chef par équipe sous le chef de projet                                        | Acceptée                    |
| [0016](0016-reglages-dans-l-ide.md)                                       | Projet et jeton GitHub réglés dans l'IDE                                         | Acceptée                    |
| [0017](0017-equipes-juridique-et-innovation.md)                           | Équipes juridique et innovation, sources OpenLegi                                | Acceptée                    |
| [0018](0018-plan-valide-dans-le-schema.md)                                | Le plan validé dessiné dans le schéma                                            | Acceptée                    |
| [0019](0019-outils-mcp-gratuits-par-role.md)                              | Outils MCP gratuits donnés par rôle                                              | Acceptée                    |
| [0020](0020-reprise-des-agents-au-redemarrage.md)                         | Les agents reprennent leur conversation au redémarrage                           | Acceptée                    |
| [0021](0021-demandes-des-agents-remontees-au-chef-de-projet.md)           | Les demandes des agents remontent au chef de projet                              | Acceptée                    |
| [0022](0022-plusieurs-projets-ouverts.md)                                 | Plusieurs projets ouverts dans un seul Polyagent                                 | Acceptée                    |
| [0023](0023-page-compilee-par-defaut.md)                                  | La page compilée par défaut avec `pnpm demarrer`                                 | Acceptée                    |
| [0024](0024-onglet-direction-et-directeur.md)                             | L'onglet Direction et son directeur                                              | Acceptée                    |
| [0025](0025-responsable-des-competences.md)                               | Le responsable des compétences et le banc d'essai                                | Acceptée                    |
| [0026](0026-directeur-financier-et-contextes.md)                          | Le directeur financier et les contextes vidés                                    | Acceptée                    |
| [0027](0027-rouvrir-tous-les-onglets.md)                                  | Rouvrir tous les onglets, aperçus en pause derrière                              | Acceptée                    |
| [0028](0028-guide-dans-l-aide.md)                                         | Un guide dans la page Aide                                                       | Acceptée                    |
| [0029](0029-directeur-pret-au-lancement.md)                               | Le directeur prêt dès le lancement                                               | Acceptée                    |
| [0030](0030-chefs-bloques-visibles.md)                                    | Les chefs de projet bloqués se voient                                            | Acceptée                    |
| [0031](0031-veille-des-terminaux.md)                                      | Les agents au repos laissent leur terminal                                       | Acceptée                    |
| [0032](0032-origine-des-requetes.md)                                      | Refuser les requêtes des autres sites                                            | Acceptée                    |
| [0033](0033-veille-rapide.md)                                             | Un agent au repos ferme son terminal au bout de 2 min                            | Acceptée                    |
| [0034](0034-telephone-sur-le-wifi.md)                                     | Le téléphone sur le Wi-Fi, appairé par QR code                                   | Acceptée                    |
| [0035](0035-application-dans-docker.md)                                   | Polyagent livré comme une image Docker                                           | Acceptée                    |
| [0036](0036-fournisseurs-de-claude-code.md)                               | D'autres fournisseurs que Anthropic derrière Claude Code                         | Acceptée                    |
| [0037](0037-annonces-vocales-et-voix-de-la-pile.md)                       | Annonces vocales, et une voix qui vit dans la pile Docker                        | Acceptée                    |
| [0038](0038-mode-auto-limite.md)                                          | Mode auto limité : les autorisations sans risque, rien d’autre                   | Acceptée                    |
| [0039](0039-choix-du-moteur-de-voix.md)                                   | Qui lit à voix haute : navigateur, Piper ou OpenAI, au choix                     | Acceptée                    |
| [0040](0040-difficulte-et-modele-par-tache.md)                            | Une difficulté par tâche, et le modèle qui va avec                               | Acceptée                    |
| [0041](0041-commande-en-cours-garde-l-agent-eveille.md)                   | Une commande en cours garde son agent éveillé                                    | Acceptée                    |
| [0042](0042-verifications-declarees-par-projet.md)                        | Les vérifications d'un projet se déclarent, backend compris                      | Acceptée                    |
| [0043](0043-build-rouge-hors-du-perimetre-de-l-agent.md)                  | Un build rouge hors du périmètre de l'agent                                      | Acceptée                    |
| [0044](0044-tests-lourds-en-integration-continue.md)                      | Tests lourds en intégration continue, lus par l'agent                            | Acceptée                    |
| [0045](0045-mesurer-ou-part-le-temps.md)                                  | Mesurer où part le temps                                                         | Acceptée                    |
| [0046](0046-question-avec-reponse-par-defaut.md)                          | Une question porte sa réponse par défaut                                         | Acceptée                    |
| [0047](0047-explorateur-de-fichiers.md)                                   | Un explorateur de fichiers, sans passer par un agent                             | Acceptée                    |
| [0048](0048-statut-des-agents-par-leurs-hooks.md)                         | L'état d'un agent donné par les hooks de son IA                                  | Acceptée                    |
| [0049](0049-preparation-du-worktree.md)                                   | Préparer le worktree d'un agent avant de lancer son IA                           | Acceptée                    |
| [0050](0050-tableau-agile.md)                                             | Un tableau agile relié au plan et aux agents                                     | Acceptée                    |
| [0051](0051-jira-cloud-et-auto-heberge.md)                                | Jira, Cloud et auto-hébergé, branché sur le tableau                              | Acceptée                    |
| [0052](0052-equipes-metier-surveillees.md)                                | Des équipes métier surveillées, sourcées, et qui progressent                     | Acceptée                    |
| [0053](0053-mobile-pwa-tailscale-notifications.md)                        | Le téléphone de partout : PWA, HTTPS par Tailscale, notifications                | Acceptée                    |
| [0054](0054-themes.md)                                                    | Des thèmes en variables CSS, choisis par appareil                                | Acceptée                    |
| [0055](0055-secrets-dans-le-trousseau.md)                                 | Les jetons et clés dans le trousseau du système                                  | Acceptée                    |
| [0056](0056-bac-a-sable-des-agents.md)                                    | Le bac à sable des agents : garde-fous, puis conteneur au choix                  | Acceptée                    |
| [0057](0057-preparer-un-projet-avec-le-directeur.md)                      | Préparer un projet avec le directeur : équipes, Jira, ports, sprint              | Acceptée                    |
| [0058](0058-le-tableau-pilote-le-travail.md)                              | Le tableau pilote le travail : carte par carte, sprint par sprint                | Acceptée, modifiée par 0072 |
| [0059](0059-de-l-idee-au-projet.md)                                       | De l'idée au projet : tableau blanc, étude, décision                             | Acceptée                    |
| [0060](0060-ecran-d-accueil.md)                                           | Un écran d'accueil au lancement, et le choix des agents à relancer               | Acceptée                    |
| [0061](0061-reprendre-les-reglages-d-un-projet.md)                        | Un nouveau projet peut reprendre les réglages d'un autre                         | Acceptée                    |
| [0062](0062-nouveau-projet-depuis-une-idee.md)                            | « Nouveau projet » part d'une idée, de la Direction ou d'un dépôt                | Acceptée                    |
| [0063](0063-seul-le-directeur-se-reveille.md)                             | Dans l'onglet Direction, seul le directeur se réveille                           | Acceptée                    |
| [0064](0064-tableau-des-idees-neuf.md)                                    | « Partir d'une idée » ouvre un tableau neuf ; les anciennes idées sont rangées   | Acceptée                    |
| [0065](0065-le-directeur-prepare-puis-lance-le-chef.md)                   | Une idée tranchée : le directeur prépare le projet, puis lance le chef de projet | Acceptée                    |
| [0066](0066-script-d-installation.md)                                     | Un script d'installation, avant une application de bureau                        | Acceptée                    |
| [0067](0067-agents-sans-phrase-de-passe-ssh.md)                           | Les terminaux d'agents ne demandent jamais de phrase de passe SSH                | Acceptée                    |
| [0068](0068-basculer-d-ia-sans-rien-perdre.md)                            | Basculer d'une IA à l'autre sans rien perdre, avec une mémoire de projet         | Acceptée                    |
| [0069](0069-ia-ajoutees-par-la-personne-modeles-choisis-par-les-chefs.md) | Des IA ajoutées par la personne, des modèles choisis par les chefs               | Acceptée                    |
| [0070](0070-whisper-pour-ecouter.md)                                      | Whisper pour écouter la personne, local ou chez OpenAI, au choix                 | Acceptée                    |
| [0071](0071-la-voix-parle-au-directeur.md)                                | Par défaut, la voix parle au directeur                                           | Acceptée                    |
| [0072](0072-le-tableau-est-une-option.md)                                 | Le tableau est une option : le chef de projet demande                            | Acceptée                    |
| [0073](0073-pause-propre-avant-la-fin-du-quota.md)                        | Pause propre avant la fin du quota, quand aucune autre IA n'est libre            | Acceptée                    |
| [0074](0074-configuration-et-creation-guidees.md)                         | Guider la première installation et la création d’un projet                       | Acceptée                    |
| [0075](0075-documentation-et-cartes-de-depart.md)                         | Une documentation et des cartes dès la création d’un projet                      | Acceptée                    |
| [0076](0076-proposer-une-etude-avant-le-lancement.md)                     | Proposer une étude de l’idée avant de lancer un projet                           | Acceptée                    |
| [0077](0077-etude-a-la-fin-des-choix.md)                                  | Lancer l’étude à la fin des choix du projet                                      | Acceptée                    |
| [0078](0078-suivre-l-etude-sur-la-page-idees.md)                          | Suivre l’étude et répondre aux agents sur la page Idées                          | Acceptée                    |
| [0079](0079-equipes-choisies-apres-l-etude.md)                            | Choisir les équipes après l’étude                                                | Acceptée                    |
| [0080](0080-onglet-metier-les-equipes-au-travail.md)                      | L’onglet Métier montre les équipes au travail et enregistre leurs décisions      | Acceptée                    |
| [0081](0081-metier-regles-actees-directeur.md)                            | L’onglet Métier montre les règles actées, le directeur demande le reste          | Acceptée                    |
| [0082](0082-ecran-du-terminal-garde-par-le-serveur.md)                    | L’écran d’un terminal est gardé par le serveur, le zoom ne change pas sa taille  | Acceptée                    |
| [0083](0083-musique-jouee-par-les-agents.md)                              | Une musique d’ambiance jouée par le code des agents                              | Acceptée                    |
| [0084](0084-interface-en-anglais.md)                                      | L’interface en français ou en anglais, au choix                                  | Acceptée                    |
| [0085](0085-autonomie-du-directeur-sur-les-cartes.md)                     | Autonomie du directeur sur les cartes en place                                   | Acceptée                    |
| [0086](0086-messages-roles-et-voix-en-anglais.md)                         | Messages du serveur, rôles et voix en anglais                                    | Acceptée                    |
| [0087](0087-ia-arretee-signalee.md)                                       | Une IA arrêtée toute seule est signalée, jamais relancée seule                   | Acceptée                    |
| [0088](0088-rejouer-la-musique-du-projet.md)                              | Rejouer la musique d’un projet                                                   | Acceptée                    |
| [0089](0089-cartes-creees-par-le-directeur.md)                            | Autonomie : le directeur crée ses propres cartes                                 | Acceptée                    |
| [0090](0090-info-bulles-des-icones.md)                                    | Une info-bulle commune à toutes les icônes                                       | Acceptée                    |
| [0091](0091-signal-de-depart-de-claude-code.md)                           | Claude Code dit lui-même quand sa session est prête                              | Acceptée                    |
| [0092](0092-carte-de-la-nouvelle-tache.md)                                | Une nouvelle tâche dit sa carte                                                  | Acceptée                    |
| [0093](0093-usine-de-l-accueil.md)                                        | Une usine à projets sur l'écran d'accueil, thème sombre par défaut               | Acceptée                    |
| [0094](0094-l-usine-joue.md)                                              | L'usine de l'accueil joue de la musique                                          | Acceptée                    |
| [0095](0095-bloc-de-discours.md)                                          | Un bloc de discours sous chaque terminal d’agent, une seule taille par terminal  | Acceptée                    |
| [0096](0096-autonomie-depuis-la-direction.md)                             | L'autonomie se lance aussi depuis l'onglet Direction                             | Acceptée                    |
| [0097](0097-limite-de-l-autonomie.md)                                     | Une limite de jetons ou de durée pour l'autonomie                                | Acceptée                    |
| [0098](0098-copier-dans-le-terminal.md)                                   | Sélectionner dans un terminal copie                                              | Acceptée                    |
| [0099](0099-le-bureau.md)                                                 | Le bureau : voir les agents au travail                                           | Acceptée                    |

Une ADR « proposée » n'est pas encore mise en œuvre : elle attend la décision de la personne qui pilote. Ordre conseillé : aucune en attente. Pour les priorités de la
[vision](../vision.md) : 0048 et 0049 (stabiliser), puis 0050, 0051 et 0052.

Modèle pour une nouvelle décision : copier une ADR existante, prendre le numéro suivant, et
remplir Statut, Date, Contexte, Décision, Conséquences.
