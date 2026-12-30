/** Agents, their terminals and dialogs, the help, the background music. */
export default {
  // components/HelpDialog.tsx
  Aide: 'Help',
  'Le principe': 'How it works',
  'Plusieurs IA de code travaillent en même temps sur le même projet, sans se marcher dessus. Chaque agent a :':
    'Several coding AIs work on the same project at the same time, without getting in each other’s way. Each agent has:',
  'son terminal, où tourne l’IA de votre choix (Claude Code, Codex, Gemini, Aider…) ;':
    'its own terminal, running the AI of your choice (Claude Code, Codex, Gemini, Aider…);',
  'sa propre copie du projet (un worktree git), sur sa branche {branch} ;':
    'its own copy of the project (a git worktree), on its own branch {branch};',
  'son build automatique, relancé à chaque modification ;':
    'its own automatic build, run again after every change;',
  'son aperçu en direct, qui ne montre que du code qui compile.':
    'its own live preview, which only ever shows code that compiles.',
  'Quand le travail d’un agent vous convient, vous le fusionnez dans {base}, puis vous poussez sur GitHub.':
    'When you are happy with an agent’s work, you merge it into {base}, then push to GitHub.',
  Démarrer: 'Start',
  'En haut à droite : le micro pour la voix, la loupe pour le zoom au survol, la note pour la musique, la cloche pour les notifications, la roue dentée pour les réglages et le point d’interrogation pour cette aide. La flèche à côté de « + Terminal » choisit son type (PowerShell, Git Bash…).':
    'At the top right: the microphone for voice, the magnifying glass for zoom on hover, the note for the music, the bell for notifications, the cog for the settings and the question mark for this help. The arrow next to “+ Terminal” chooses its type (PowerShell, Git Bash…).',
  'Cliquez sur « + Nouvel agent ».': 'Click “+ New agent”.',
  'Donnez un nom et une tâche, choisissez l’IA, son modèle si besoin (dans la liste des modèles que l’IA annonce, ou « Autre… ») et le terminal. Ces choix sont repris pour l’agent suivant.':
    'Give it a name and a task, then choose the AI, its model if needed (from the list of models the AI offers, or “Other…”) and the terminal. These choices are kept for the next agent.',
  'L’IA démarre dans le terminal de l’agent : écrivez-lui votre demande.':
    'The AI starts in the agent’s terminal: type your request there.',
  'Le temps de la copie du projet, du premier build et du démarrage de l’IA, une carte en bas à gauche montre chaque agent en création, son rôle et où il en est.':
    'While the project is being copied, built for the first time and the AI is starting, a card at the bottom left shows each agent being created, its role and how far along it is.',
  'Pour essayer sans IA, choisissez un agent factice.':
    'To try it without an AI, choose a fake agent.',
  'Suivre le travail': 'Following the work',
  'La frise sous la barre du haut a un point par agent : rouge, son IA attend votre réponse ; orange, erreur ou conflit ; bleu, elle travaille ; vert, prêt à fusionner ; gris, au repos. Survolez pour le détail, cliquez pour aller à l’agent.':
    'The strip under the top bar has one dot per agent: red, its AI is waiting for your answer; orange, error or conflict; blue, it is working; green, ready to merge; grey, idle. Hover for details, click to go to the agent.',
  'Le badge passe à « Build réussi » ou « Erreur de build ». Avec « Auto-correction », les erreurs sont renvoyées à l’IA dans son terminal.':
    'The badge changes to “Build passed” or “Build error”. With “Auto-fix”, errors are sent back to the AI in its terminal.',
  'Aperçu : l’application en direct. « Ouvrir dans un onglet » l’affiche en grand, avec accès au backend du projet.':
    'Preview: the live application. “Open in a tab” shows it full size, with access to the project’s backend.',
  'Schéma : un nœud par fichier de {src}, coloré selon son état. Cliquez un nœud pour lire ou modifier le fichier, ou « Pointer un élément » dans l’aperçu pour retrouver le fichier qui l’affiche. Cinq vues : « Projet » (tout le projet et ce que chaque agent y change), « Plan » (les étapes du plan validé et où elles en sont), « Tableau » (les cartes et le sprint), « Métier » (les règles que vous avez validées) et « Agent ».':
    'Diagram: one node per file in {src}, coloured by its state. Click a node to read or edit the file, or use “Pick an element” in the preview to find the file that displays it. There are five views: “Project” (the whole project and what each agent is changing in it), “Plan” (the steps of the approved plan and how far they have got), “Board” (the cards and the sprint), “Business” (the rules you have approved) and “Agent”.',
  'Les boutons « Schéma » et « Aperçu » de la barre du haut affichent ou masquent chacun sa partie. Leurs petites icônes en haut à droite les mettent en plein écran (Échap pour revenir) ou les réduisent en petit carré dans le coin, toujours en direct : touchez le carré pour l’agrandir.':
    'The “Diagram” and “Preview” buttons in the top bar each show or hide their own part. The small icons at the top right of each part make it full screen (Esc to go back) or shrink it to a small square in the corner, still live: touch the square to enlarge it.',
  '« Fichiers » (ou Ctrl+P) : tout le dépôt, pas seulement l’application web, sans passer par un agent. En haut du panneau, choisissez la branche de base (lecture seule) ou le dossier d’un agent, où vous pouvez modifier et enregistrer (Ctrl+S). Cherchez par nom, ou cochez « contenu » pour chercher dans les fichiers. Un fichier Markdown s’affiche mis en forme. Les fichiers de secrets ({env}, clés, jetons) n’y sont jamais. Comme Win + flèche : Ctrl+Alt+← ou → pose le panneau à gauche ou à droite, à côté des terminaux (tirez son bord pour la largeur), Ctrl+Alt+↑ le met en plein écran, Ctrl+Alt+↓ le ferme. ⧉ l’ouvre dans une fenêtre à part, à placer où vous voulez.':
    '“Files” (or Ctrl+P): the whole repository, not just the web application, without going through an agent. At the top of the panel, choose the base branch (read-only) or an agent’s folder, where you can edit and save (Ctrl+S). Search by name, or tick “content” to search inside the files. Markdown files are shown formatted. Files holding secrets ({env}, keys, tokens) are never listed. Like Win + arrow: Ctrl+Alt+← or → places the panel on the left or right, beside the terminals (drag its edge to change the width), Ctrl+Alt+↑ makes it full screen, Ctrl+Alt+↓ closes it. ⧉ opens it in a separate window that you can put wherever you like.',
  'Dans la vue « Plan », une étape dont un agent travaille porte un anneau vert qui tourne. Chaque étape dit aussi « À valider par la personne » (une réponse, une autorisation, une branche prête à fusionner ou un build abandonné) ou « Avance seule ». Rester 3 secondes sur une étape l’agrandit (réglage « Zoom au survol »).':
    'In the “Plan” view, a step whose agent is working has a spinning green ring. Each step also says “For you to approve” (an answer, a permission, a branch ready to merge or an abandoned build) or “Moving on by itself”. Staying on a step for 3 seconds enlarges it (“Zoom on hover” setting).',
  'Chaque agent montre un badge de difficulté (1 à 4, du bleu au rouge) avec son modèle. Le chef de projet fixe la difficulté, et le modèle vient de la table des Réglages.':
    'Each agent shows a difficulty badge (1 to 4, from blue to red) with its model. The project lead sets the difficulty, and the model comes from the table in Settings.',
  'Replay : rejoue la construction étape par étape.':
    'Replay: plays back the construction step by step.',
  'Pause, Auto et agents finis': 'Pause, Auto and finished agents',
  '« Pause » (puis « Reprendre ») coupe l’alerte « à l’arrêt » du projet tant que vous ne reprenez pas. La pause tombe aussi quand un agent se remet au travail.':
    '“Pause” (then “Resume”) silences the project’s “stopped” alert until you resume. The pause also ends when an agent goes back to work.',
  '« Auto » valide à votre place les demandes d’autorisation d’une commande qui lit ou vérifie le projet ({status}, {ls}, {test}, {lint}…). Il est éteint par défaut et après chaque redémarrage. Il ne valide jamais une installation, une suppression, un push, un fichier à modifier ni internet. Chaque validation est écrite dans l’historique de l’agent ; survolez le bouton pour les dernières.':
    '“Auto” approves permission requests for you when the command only reads or checks the project ({status}, {ls}, {test}, {lint}…). It is off by default and after every restart. It never approves an installation, a deletion, a push, a file edit or internet access. Every approval is written in the agent’s history; hover over the button to see the latest ones.',
  'Un agent est fini quand sa branche est fusionnée et qu’il n’a rien en attente. « Fermer les finis (N) » les supprime, après confirmation. Le directeur, le chef de projet ou un chef d’équipe peuvent aussi fermer un agent fini (outil {tool}), jamais un agent au travail ni non fusionné.':
    'An agent is finished when its branch is merged and it has nothing pending. “Close finished (N)” deletes them, after confirmation. The director, the project lead or a team lead can also close a finished agent ({tool} tool), but never one that is working or not merged.',
  'Le directeur et les chefs reçoivent une durée estimée pour chaque tâche, d’après les tâches du même rôle et de la même difficulté déjà faites. Rien ne s’affiche avant deux tâches comparables.':
    'The director and the leads are given an estimated duration for each task, based on completed tasks with the same role and difficulty. Nothing is shown until there are two comparable tasks.',
  Valider: 'Approve',
  '« Diff et commit » pour relire puis enregistrer (refusé si le build échoue).':
    '“Diff and commit” to review, then save (refused if the build fails).',
  '« Fusionner » amène la branche de l’agent dans {base}, seulement si le build passe après fusion. En cas de conflit, l’IA reçoit la liste des fichiers.':
    '“Merge” brings the agent’s branch into {base}, only if the build passes after the merge. If there is a conflict, the AI is given the list of files.',
  'Le bouton {button} en haut règle le dépôt distant et pousse.':
    'The {button} button at the top sets the remote repository and pushes.',
  'En équipe': 'Working as a team',
  'Dans « + Nouvel agent », choisissez un rôle d’une équipe : dev (architecte, développeurs, testeur, relecteur, sécurité), design (UX, UI, textes), marketing (rédacteur, SEO, traducteur), juridique (DPO, juristes IA, licences et marketing) ou recherche et innovation (veilleur, critique, innovateur, coach de compétences). L’IA reçoit ses consignes et sa tâche toute seule.':
    'In “+ New agent”, choose a role from a team: dev (architect, developers, tester, reviewer, security), design (UX, UI, copy), marketing (writer, SEO, translator), legal (DPO, AI lawyers, licences and marketing) or research and innovation (technology watcher, critic, innovator, skills coach). The AI receives its instructions and its task automatically.',
  '« Chef de projet » : cochez les équipes du projet et donnez-lui un objectif, ou laissez l’objectif vide. Il lit d’abord la documentation du projet (README, CLAUDE.md, dossier docs) ; sans objectif, il dit où en est le projet et propose la suite. Il propose un plan, attend votre « oui » (tapez o puis Entrée dans son terminal), puis crée le chef de chaque équipe utile. Dès votre « oui », le plan s’affiche dans le schéma (vue « Plan ») et suit le travail de chaque étape. Chaque chef d’équipe crée et suit ses agents, puis lui rend compte. Personne ne fusionne à votre place : c’est vous qui validez.':
    '“Project lead”: tick the project’s teams and give it an objective, or leave the objective empty. It first reads the project’s documentation (README, CLAUDE.md, docs folder); without an objective, it tells you where the project stands and suggests what to do next. It proposes a plan, waits for your “yes” (type y then Enter in its terminal), then creates the lead of each team it needs. As soon as you say “yes”, the plan appears in the diagram (“Plan” view) and follows the work on each step. Each team lead creates and follows its own agents, then reports back to the project lead. Nobody merges for you: you are the one who approves.',
  'Les demandes d’autorisation des agents (une commande, un fichier à modifier) arrivent dans le terminal du chef de projet : répondez-lui « oui », « non » ou le numéro du choix, il le transmet à l’agent.':
    'Permission requests from the agents (a command, a file to edit) arrive in the project lead’s terminal: answer “yes”, “no” or the number of your choice, and it passes the answer on to the agent.',
  'Le badge « Chef de projet · équipes » de son panneau change les équipes. La frise groupe les agents par équipe, chef en tête.':
    'The “teams” badge on the project lead’s panel changes the teams. The strip groups the agents by team, lead first.',
  'Pour écrire à un agent : « Dis au chef de projet : … », « Dis au chef design : … », « Demande au testeur de … », « Réponds oui à l’agent 2 ».':
    'To write to an agent: “Tell the project lead: …”, “Tell the design lead: …”, “Ask the tester to …”, “Answer yes to agent 2”.',
  'À la voix': 'By voice',
  'Bouton « Voix », puis par exemple : « Fais-moi le point », « Montre-moi le nœud App », « Ouvre le fichier Commande », « Fusionne l’agent 1 ». Fusionner, pousser, annuler ou supprimer demandent un « oui ».':
    '“Voice” button, then for example: “Give me an update”, “Show me the App node”, “Open the Order file”, “Merge agent 1”. Merging, pushing, discarding or deleting asks for a “yes”.',
  'Touchez « Parler » une fois et parlez : la phrase part quand vous vous taisez.':
    'Touch “Speak” once and talk: the sentence is sent when you stop talking.',
  'Au clavier, maintenez la barre d’espace (en dehors d’un terminal ou d’un champ de texte).':
    'On the keyboard, hold down the space bar (outside a terminal or a text field).',
  'Cochez « Dis Polyagent » dans le panneau Voix : l’IDE écoute en permanence et répond à « Dis Polyagent, fais-moi le point ». Le point rouge sur « Voix » montre que l’écoute est active.':
    'Tick “Hey Polyagent” in the Voice panel: the IDE listens all the time and answers “Hey Polyagent, give me an update”. The red dot on “Voice” shows that it is listening.',
  '« Annonces vocales » : Polyagent dit à voix haute un compte rendu, une question d’agent ou un projet à l’arrêt. Les questions passent en premier. Le directeur peut aussi parler avec ses mots (outil {tool}).':
    '“Spoken announcements”: Polyagent reads out a report, a question from an agent or a stopped project. Questions come first. The director can also speak in its own words ({tool} tool).',
  '« Écouter ma réponse » : après une question dite à voix haute, le micro s’ouvre seul. Votre réponse part à l’agent qui a posé la question. Ces deux cases sont décochées au départ.':
    '“Listen for my answer”: after a question is read out, the microphone opens by itself. Your answer goes to the agent that asked the question. Both of these boxes are unticked to begin with.',
  'Réglages > Voix choisit qui lit : le navigateur (gratuit, toujours là), Piper (voix locale de la pile Docker, si elle est lancée) ou OpenAI, avec votre clé. Avec OpenAI, les phrases dites quittent le PC. « Essayer la voix » lit une phrase et dit ce qui ne va pas.':
    'Settings > Voice chooses who reads aloud: the browser (free, always available), Piper (a local voice from the Docker stack, if it is running) or OpenAI, with your key. With OpenAI, the sentences read out leave the PC. “Try the voice” reads a sentence and tells you if something is wrong.',
  'Votre projet et GitHub': 'Your project and GitHub',
  'Sans réglage, l’IDE travaille sur un projet de démo. Le bouton « Réglages » (ou le nom du projet, en haut) choisit le projet :':
    'Until you choose a project, the IDE works on a demo one. The “Settings” button (or the project’s name, at the top) chooses the project:',
  '« Ouvrir un dossier » : un dépôt déjà cloné sur ce PC, par exemple {folder}. Son historique et son GitHub sont gardés.':
    '“Open a folder”: a repository already cloned on this PC, for example {folder}. Its history and its GitHub link are kept.',
  'C:/projets/mon-projet': 'C:/projects/my-project',
  '« Cloner depuis GitHub » : choisissez un de vos dépôts ou collez son adresse.':
    '“Clone from GitHub”: choose one of your repositories or paste its address.',
  'Avec « Nouveau projet », décrivez votre idée, choisissez votre suivi et vos équipes, puis décidez si le chef de projet et le directeur doivent démarrer. « Démarrage guidé », sur l’écran d’accueil, connecte vos IA, GitHub et Jira, puis enchaîne sur votre projet.':
    'With “New project”, describe your idea, choose how to track the work and which teams you want, then decide whether the project lead and the director should start. “Guided start”, on the welcome screen, connects your AIs, GitHub and Jira, then moves on to your project.',
  'L’IDE trouve seul le dossier de l’application web, comme {frontend} dans un dépôt avec backend : seul le front est compilé, prévisualisé et dessiné en schéma. Un dépôt sans application web s’ouvre aussi, sans build ni aperçu. Les agents d’un projet s’arrêtent quand vous en ouvrez un autre et reviennent quand vous le rouvrez. Au retour, chaque IA redémarre seule : Claude Code reprend sa conversation là où elle en était.':
    'The IDE finds the web application’s folder by itself, such as {frontend} in a repository with a backend: only the front end is built, previewed and drawn as a diagram. A repository without a web application opens too, with no build or preview. A project’s agents stop when you open another one in its place and come back when you reopen it. Each AI then restarts by itself: Claude Code picks up its conversation where it left off.',
  'Plusieurs projets peuvent rester ouverts, un par onglet sous la barre du haut : « + » en ouvre un autre à côté, × le ferme. Les projets des autres onglets continuent, avec leurs agents ; un point rouge sur un onglet signale une IA qui attend votre réponse, et l’onglet écrit « chef : attend », « chef : IA arrêtée » ou « à l’arrêt » quand son chef de projet est bloqué ou que plus personne n’y travaille. Dans l’onglet Direction, une ligne par projet dit ce que fait son chef de projet, les bloqués en premier : un clic y mène. Seul l’onglet devant fait tourner ses aperçus, pour garder la mémoire : ceux des autres reprennent quand vous les choisissez. Au lancement suivant, tous les onglets ouverts reviennent, Direction comprise.':
    'Several projects can stay open, one per tab under the top bar: “+” opens another one alongside, × closes it. Projects in the other tabs carry on, with their agents; a red dot on a tab means an AI is waiting for your answer, and the tab says “lead: waiting”, “lead: AI stopped” or “stopped” when its project lead is blocked or nobody is working there any more. In the Direction tab, one line per project says what its project lead is doing, blocked ones first: click it to go there. Only the tab in front runs its previews, to save memory: the others resume when you select them. The next time you start Polyagent, all the open tabs come back, including Direction.',
  'Le bouton « Direction », à gauche des onglets, ouvre l’onglet Direction. Créez-y le directeur (bouton « Directeur ») : il suit tous les projets, reçoit les comptes rendus des chefs de projet et les demandes des agents, et vous présente les règles métier à valider. Répondez-lui dans son terminal ou à la voix, il transmet. Il prépare aussi vos projets avec vous (équipes, Jira, découpage en cartes). Il ne code pas et ne fusionne rien.':
    'The “Direction” button, to the left of the tabs, opens the Direction tab. Create the director there (“Director” button): it follows all the projects and receives the project leads’ reports and the agents’ requests, and shows you the business rules to approve. Answer it in its terminal or by voice and it passes your answer on. It also prepares your projects with you (teams, Jira, breakdown into cards). It does not write code or merge anything.',
  'À côté, le bouton « Compétences » crée le responsable des compétences : il interroge les coachs de compétences de chaque projet et propose de meilleures fiches de rôle. Chaque proposition refait des tâches de référence au banc d’essai, ancienne et nouvelle fiche côte à côte. Dans Réglages > Compétences, vous comparez, appliquez une version meilleure ou égale, refusez, et revenez à la précédente d’un clic.':
    'Next to it, the “Skills” button creates the skills manager: it questions each project’s skills coaches and suggests better role sheets. Each suggestion is tested by redoing reference tasks on the test bench, with the old and new sheets side by side. In Settings > Skills, you compare them, apply a version that is better or as good, refuse it, or go back to the previous one in one click.',
  'Le bouton « Coûts » crée le directeur financier : il suit les jetons de chaque agent, vous alerte au-delà du budget du jour, change les modèles en lot et fait vider les contextes trop longs entre deux tâches, avec votre accord. Réglages > Coûts montre les mêmes chiffres. Lui et le responsable des compétences rendent compte au directeur.':
    'The “Costs” button creates the finance director: it tracks each agent’s tokens, warns you when the daily budget is exceeded, changes models in bulk and has contexts that are too long cleared between two tasks, with your agreement. Settings > Costs shows the same figures. The finance director and the skills manager both report to the director.',
  'Pour cloner un dépôt privé et pousser, enregistrez un jeton GitHub dans l’onglet GitHub des réglages. Il reste sur ce PC et n’est envoyé qu’à github.com.':
    'To clone a private repository and push, save a GitHub token in the GitHub tab of the settings. It stays on this PC and is only ever sent to github.com.',
  'L’équipe juridique lit la loi par OpenLegi (Légifrance, EUR-Lex) : enregistrez votre jeton OpenLegi dans l’onglet OpenLegi avant de créer ses agents.':
    'The legal team reads the law through OpenLegi (Légifrance, EUR-Lex): save your OpenLegi token in the OpenLegi tab before creating its agents.',
  'Chaque rôle reçoit aussi des outils gratuits (documentation à jour, navigateur, audit d’accessibilité, sécurité, recherche) : l’onglet Outils les liste, dit s’il manque un programme, et donne les plugins Claude Code à installer une fois.':
    'Each role also gets free tools (up-to-date documentation, browser, accessibility audit, security, search): the Tools tab lists them, tells you if a program is missing, and gives the Claude Code plugins to install once.',
  'Musique d’ambiance': 'Background music',
  'La note de musique, en haut à droite, lance une musique jouée par les agents au travail, dans tous les projets ouverts. Chacun a son instrument et joue les lignes de code qu’il écrit ; la harpe salue un build réussi, le cor signale un build rouge. L’harmonie s’inspire de Satie et de Pachelbel. Cliquez sur la note pour la lancer, régler le volume ou la couper ; passez la souris dessus pour voir qui joue.':
    'The music note, at the top right, starts music played by the agents at work, in all the open projects. Each one has its own instrument and plays the lines of code it writes; the harp greets a green build, the horn signals a red one. The harmony is inspired by Satie and Pachelbel. Click the note to start it, set the volume or stop it; hover over it to see who is playing.',
  Terminaux: 'Terminals',
  "Le menu à côté de « + Terminal » choisit le type des nouveaux terminaux (PowerShell, Git Bash…). « Zoom au survol » agrandit le terminal sous la souris au bout de 3 secondes (et, dans le schéma du plan, l'étape sous la souris). En bas de chaque terminal d’agent, le « bloc de discours » est l’endroit où écrire : le curseur s’y place seul, Entrée envoie, Maj+Entrée passe à la ligne. Le bouton à côté de × met un terminal en plein écran ; ce bouton ou la croix le remettent dans la grille (en plein écran, la croix ne supprime jamais l’agent). Sur téléphone, glissez le doigt sur un terminal pour remonter dans la conversation. Le terminal du chef de projet est toujours le premier.":
    'The menu next to “+ Terminal” chooses the type of new terminals (PowerShell, Git Bash…). “Zoom on hover” enlarges the terminal under the mouse after 3 seconds (and, in the plan diagram, the step under the mouse). At the bottom of each agent’s terminal, the “message box” is the place to write: the cursor goes there by itself, Enter sends, Shift+Enter starts a new line. The button next to × makes a terminal full screen; that button or the cross puts it back in the grid (in full screen, the cross never deletes the agent). On a phone, slide your finger over a terminal to scroll back through the conversation. The project lead’s terminal always comes first.',
  'Le nombre de terminaux ouverts en même temps est limité (Réglages > Projet, tous les onglets ensemble). Quand le quota d’une IA dépasse le seuil (Réglages > Projet, 90 % par défaut) et qu’aucune autre IA n’est disponible, ses agents écrivent leur passation et se mettent en veille ; ils reprennent seuls au retour du quota. Si une autre IA prend la suite d’un agent, elle reçoit sa passation, ou la fin de sa conversation (Claude Code et Codex) quand l’ancienne IA ne répond plus. À la limite de terminaux, Polyagent met en veille l’agent au repos depuis le plus longtemps : son terminal se ferme, sa branche et sa conversation restent. Il se réveille dès qu’on lui écrit, ou par son bouton « Réveiller ». Les agents d’un onglet en arrière-plan au repos depuis 10 minutes s’endorment aussi. Un chef de projet et le directeur ne sont jamais mis en veille. Si personne ne peut s’endormir, le nouvel agent attend son tour et démarre seul dès qu’un terminal se libère.':
    'The number of terminals open at the same time is limited (Settings > Project, all tabs together). When an AI’s quota goes over the threshold (Settings > Project, 90% by default) and no other AI is available, its agents write their handoff and go to sleep; they resume by themselves when the quota comes back. If another AI takes over from an agent, it receives its handoff, or the end of its conversation (Claude Code and Codex) when the old AI no longer answers. When the terminal limit is reached, Polyagent puts to sleep the agent that has been idle the longest: its terminal closes, its branch and its conversation stay. It wakes up as soon as someone writes to it, or with its “Wake up” button. Agents in a background tab that have been idle for 10 minutes fall asleep too. A project lead and the director are never put to sleep. If nobody can go to sleep, the new agent waits its turn and starts by itself as soon as a terminal is free.',
  'Plus de détails dans le dépôt Polyagent : {install} pour installer et essayer, {runbook} en cas de souci.':
    'More details in the Polyagent repository: {install} to install it and try it out, {runbook} if something goes wrong.',
  'Le guide n’a pas de terminal': 'The guide has no terminal',
  '{name} : posez votre question': '{name}: ask your question',
  'Masquer le guide': 'Hide the guide',
  'Une question sur Polyagent ? Le guide, une IA en lecture seule, lit cette documentation et l’état de vos onglets, puis vous répond ici. Il ne modifie rien.':
    'A question about Polyagent? The guide, a read-only AI, reads this documentation and the state of your tabs, then answers you here. It does not change anything.',
  'Ouverture…': 'Opening…',
  'Demander au guide': 'Ask the guide',
  // components/NewAgentDialog.tsx
  'Agent factice : ajoute un composant': 'Fake agent: adds a component',
  'Agent factice : erreur puis correction': 'Fake agent: error, then fix',
  'Agent factice : pose une question': 'Fake agent: asks a question',
  'Shell seul, sans agent': 'Shell only, no agent',
  'Autre commande…': 'Other command…',
  'Registre national des entreprises': 'National business register',
  'Choisissez au moins une équipe pour le chef de projet.':
    'Choose at least one team for the project lead.',
  'Nouvel agent': 'New agent',
  Rôle: 'Role',
  'Aucun : un agent seul': 'None: a standalone agent',
  'Il attend votre « oui » sur son plan, puis crée le chef de chaque équipe cochée. Personne ne fusionne ni ne pousse à votre place.':
    'It waits for your “yes” on its plan, then creates the lead of each ticked team. Nobody merges or pushes for you.',
  'Créé par vous, il attend votre « oui » sur son plan avant de créer les agents de son équipe. Il ne fusionne ni ne pousse jamais.':
    'Created by you, it waits for your “yes” on its plan before creating its team’s agents. It never merges or pushes.',
  'Sources OpenLegi : {sources}.': 'OpenLegi sources: {sources}.',
  'Aucun jeton OpenLegi : enregistrez-le dans Réglages, onglet OpenLegi, sinon ses références seront « à vérifier ».':
    'No OpenLegi token: save one in Settings, OpenLegi tab, otherwise its references will be marked “to be checked”.',
  'Équipes du projet': 'Project teams',
  Nom: 'Name',
  'Agent 1': 'Agent 1',
  Objectif: 'Objective',
  Tâche: 'Task',
  'Facultatif : sans objectif, il propose la suite d’après la documentation':
    'Optional: without an objective, it suggests what to do next from the documentation',
  'Ajouter un espace client avec connexion': 'Add a customer area with login',
  'Ajouter une liste de tâches': 'Add a to-do list',
  'IA lancée dans le terminal': 'AI started in the terminal',
  'Mes IA': 'My AIs',
  Autres: 'Others',
  Programmes: 'Programs',
  Modèle: 'Model',
  Terminal: 'Terminal',
  Commande: 'Command',
  "L'agent travaille dans son propre worktree git, sur une branche dédiée. L'IA choisie doit être installée sur la machine qui fait tourner le serveur. L’IA, le modèle et le terminal choisis sont proposés par défaut pour l’agent suivant.":
    'The agent works in its own git worktree, on a dedicated branch. The chosen AI must be installed on the machine running the server. The AI, model and terminal you choose are offered by default for the next agent.',
  Annuler: 'Cancel',
  'Création…': 'Creating…',
  "Créer l'agent": 'Create agent',
  // components/AgentPane.tsx
  'Préparation du dossier de l’agent : son IA démarre ensuite.':
    'Preparing the agent’s folder: its AI starts afterwards.',
  'Préparation échouée : son IA n’est pas lancée.':
    'Preparation failed: its AI has not been started.',
  'Relancer la préparation': 'Restart the preparation',
  'Lancer quand même': 'Start anyway',
  'Conflits à résoudre': 'Conflicts to resolve',
  'Commitez ou annulez les modifications d’abord': 'Commit or discard the changes first',
  'Aucun commit de plus que {base}': 'No commits ahead of {base}',
  'Supprimer {name}': 'Delete {name}',
  'En veille : son terminal est libéré pour les autres agents. Sa branche, ses fichiers et sa conversation restent.':
    'Asleep: its terminal has been freed for the other agents. Its branch, its files and its conversation are kept.',
  '« {text} »': '“{text}”',
  Réveiller: 'Wake up',
  'Il se réveille aussi seul quand on lui écrit, et reprend sa conversation.':
    'It also wakes up by itself when someone writes to it, and picks up its conversation.',
  'En attente d’un terminal libre : il démarre dès qu’un terminal se libère. Pour ne pas attendre, relevez la limite dans Réglages > Projet.':
    'Waiting for a free terminal: it starts as soon as one is available. To avoid waiting, raise the limit in Settings > Project.',
  'Choisir les équipes du projet': 'Choose the project’s teams',
  '{role} · équipes': '{role} · teams',
  'Claude Code servi par {provider}': 'Claude Code served by {provider}',
  Conflit: 'Conflict',
  'Conflit avec {base} dans {files}.': 'Conflict with {base} in {files}.',
  'L’agent a reçu la liste des fichiers.': 'The agent has been given the list of files.',
  'Résolvez les marqueurs <<<<<<< dans le terminal.':
    'Resolve the <<<<<<< markers in the terminal.',
  'Conflits résolus : fusionnez à nouveau pour terminer.':
    'Conflicts resolved: merge again to finish.',
  '{n} erreur(s) de build': '{n} build error(s)',
  'Tests en échec ({n} ligne(s))': 'Tests failed ({n} line(s))',
  '{check} en échec ({n} ligne(s))': '{check} failed ({n} line(s))',
  'Build ou tests toujours rouges : modèle changé {from} → {to} ({n} fois).':
    'Build or tests still red: model changed {from} → {to} ({n} times).',
  'Build ou tests toujours rouges : modèle changé {from} → {to}.':
    'Build or tests still red: model changed {from} → {to}.',
  'Auto-correction arrêtée après {n} essais': 'Auto-fix stopped after {n} attempts',
  '{n} message(s) renvoyé(s) à l’agent': '{n} message(s) sent back to the agent',
  'Renvoyer automatiquement les erreurs de build et les conflits à l’agent':
    'Automatically send build errors and conflicts back to the agent',
  'Auto-correction': 'Auto-fix',
  '{n} commit(s) de plus que {base}': '{n} commit(s) ahead of {base}',
  '{n} commit(s) de {base} pas encore dans cette branche':
    '{n} commit(s) from {base} not yet in this branch',
  'Diff et commit': 'Diff and commit',
  'Fusionner {branch} dans {base}': 'Merge {branch} into {base}',
  Fusionner: 'Merge',
  Aperçu: 'Preview',
  'Remplacer {current} par {next} pour {agent} ? Même tâche, même branche, mêmes fichiers : il écrit sa passation, puis {next} reprend.':
    'Replace {current} with {next} for {agent}? Same task, same branch, same files: it writes its handoff, then {next} takes over.',
  'Changer d’IA': 'Change AI',
  'IA actuelle : {ai}': 'Current AI: {ai}',
  'IA en cours de changement…': 'Changing AI…',
  'IA : {ai}': 'AI: {ai}',
  'Passer à {ai}': 'Switch to {ai}',
  // components/MessageBox.tsx
  'Bloc de discours': 'Message box',
  'Écrivez ici : Entrée envoie, Maj+Entrée passe à la ligne':
    'Write here: Enter sends, Shift+Enter starts a new line',
  'Écrivez ici': 'Write here',
  'L’IA attend un choix : flèches, chiffres, Entrée et Échap lui vont directement':
    'The AI is waiting for a choice: arrows, digits, Enter and Esc go straight to it',
  'L’IA attend un choix : votre texte n’est pas envoyé.':
    'The AI is waiting for a choice: your text is not sent.',
  'Répondre au choix': 'Answer the choice',
  'Votre texte est gardé, il revient après le choix.':
    'Your text is kept, it comes back after the choice.',
  'Terminal non connecté : votre texte est gardé.': 'Terminal not connected: your text is kept.',
  Envoyer: 'Send',
  // components/TerminalPane.tsx
  'Tab : accepter la proposition': 'Tab: accept the suggestion',
  'Maj+Tab : changer de mode': 'Shift+Tab: change mode',
  Échap: 'Esc',
  'Échap : interrompre, annuler': 'Esc: interrupt, cancel',
  'Flèche haut': 'Up arrow',
  'Flèche bas': 'Down arrow',
  'Flèche gauche': 'Left arrow',
  'Flèche droite': 'Right arrow',
  'Entrée : valider': 'Enter: confirm',
  'Ctrl+C : arrêter': 'Ctrl+C: stop',
  'Connexion…': 'Connecting…',
  Connecté: 'Connected',
  Terminé: 'Done',
  Erreur: 'Error',
  'Remettre {title} dans la grille': 'Put {title} back in the grid',
  'Afficher {title} en plein écran': 'Show {title} full screen',
  'Remettre dans la grille': 'Put back in the grid',
  'Plein écran': 'Full screen',
  'Quitter le plein écran': 'Exit full screen',
  'Fermer {title}': 'Close {title}',
  Touches: 'Keys',
  // components/PendingQuestions.tsx
  'Les questions des agents qui attendent votre réponse, avec leur proposition':
    'Questions from agents waiting for your answer, with their suggestion',
  'À valider ({n})': 'To approve ({n})',
  'À valider': 'To approve',
  'Aucune question n’attend votre réponse.': 'No question is waiting for your answer.',
  'Vous allez répondre, à votre nom :': 'You are about to answer, in your name:',
  '{agent} ({project}) : « {answer} »': '{agent} ({project}): “{answer}”',
  Revenir: 'Go back',
  'Confirmer {n} réponses': 'Confirm {n} answers',
  'Confirmer {n} réponse': 'Confirm {n} answer',
  'Choisir la proposition de {agent}': 'Select the suggestion from {agent}',
  'depuis {time}': 'for {time}',
  'Proposé : {answer}': 'Suggested: {answer}',
  Accepter: 'Accept',
  'Sans proposition : répondez dans son terminal ou par le directeur.':
    'No suggestion: answer in its terminal or through the director.',
  'Accepter la sélection ({n})': 'Accept selection ({n})',
  'Réponse envoyée à {agents}.': 'Answer sent to {agents}.',
  'Pas envoyée : {reasons}.': 'Not sent: {reasons}.',
  ' ; ': '; ',
  // components/ModelPermissions.tsx
  'Modèle de pointe': 'Top-tier model',
  'Budget du jour dépassé': 'Daily budget exceeded',
  'Toujours rouge au plus haut de la grille': 'Still red at the top of the grid',
  'Les modèles coûteux demandés pour des agents : rien ne change sans ton accord':
    'Expensive models requested for agents: nothing changes without your agreement',
  'Modèles à valider ({n})': 'Models to approve ({n})',
  'Modèles à valider': 'Models to approve',
  'Plus rien à valider.': 'Nothing left to approve.',
  '{model} pour {agent}': '{model} for {agent}',
  '{why}, difficulté {n}.': '{why}, difficulty {n}.',
  'En attendant : {model}.': 'In the meantime: {model}.',
  'Oui, passer à {model}': 'Yes, switch to {model}',
  Non: 'No',
  // components/BuildBadge.tsx
  'Sans build': 'No build',
  'Build en cours': 'Building',
  Modifié: 'Changed',
  'Build réussi': 'Build passed',
  'Erreur de build': 'Build error',
  'À faire': 'To do',
  'CI : envoi…': 'CI: pushing…',
  'CI en cours': 'CI running',
  'CI verte': 'CI green',
  'CI rouge': 'CI red',
  'Pas de CI': 'No CI',
  'CI : erreur': 'CI: error',
  'En échec : {checks}': 'Failed: {checks}',
  'vérification en cours': 'check in progress',
  réussie: 'passed',
  'en échec': 'failed',
  '{name} : {status}': '{name}: {status}',
  // components/AgentCapabilities.tsx
  mécanique: 'mechanical',
  'fonctionnalité bornée': 'self-contained feature',
  'plusieurs modules ou risque': 'several modules or some risk',
  'décision ou relecture finale': 'decision or final review',
  'Difficulté {n} ({level}) : {reason}': 'Difficulty {n} ({level}): {reason}',
  'Difficulté {n} ({level})': 'Difficulty {n} ({level})',
  'Modèle choisi à la création': 'Model chosen at creation',
  'modèle par défaut': 'default model',
  'Connecteurs : {names}': 'Connectors: {names}',
  '{n} connecteurs': '{n} connectors',
  '{n} connecteur': '{n} connector',
  'Compétences : {names}': 'Skills: {names}',
  '{n} compétences': '{n} skills',
  '{n} compétence': '{n} skill',
  // components/DiffDialog.tsx
  'Diff de {agent}': 'Diff of {agent}',
  '{files} fichier(s) non commité(s), {commits} commit(s)':
    '{files} uncommitted file(s), {commits} commit(s)',
  'Chargement…': 'Loading…',
  'Aucune différence avec la branche principale.': 'No difference from the main branch.',
  'Message de commit': 'Commit message',
  'Il faut des modifications et un build réussi': 'You need changes and a successful build',
  Commiter: 'Commit',
  'Annuler toutes les modifications non commitées de cet agent ?':
    'Discard all of this agent’s uncommitted changes?',
  'Annuler les modifs': 'Discard changes',
  // components/NotificationsButton.tsx
  'Les notifications sont bloquées pour Polyagent dans les réglages du navigateur.':
    'Notifications are blocked for Polyagent in the browser settings.',
  'Notifications : {error}': 'Notifications: {error}',
  'Couper les notifications': 'Turn off notifications',
  'Recevoir les notifications': 'Get notifications',
  'Notifications activées sur cet appareil : « <agent> vous attend ». Cliquer pour les couper.':
    'Notifications are on for this device: “<agent> is waiting for you”. Click to turn them off.',
  'Recevoir une notification sur cet appareil quand un agent vous attend':
    'Get a notification on this device when an agent is waiting for you',
  // components/TokenCounter.tsx
  'Jetons pondérés dépensés aujourd’hui : {spent} sur {budget} ({share} %)':
    'Weighted tokens spent today: {spent} of {budget} ({share}%)',
  'Jetons pondérés dépensés aujourd’hui : {spent}': 'Weighted tokens spent today: {spent}',
  '{name} : {spent}': '{name}: {spent}',
  'Depuis le début : {spent}': 'Since the beginning: {spent}',
  'Le serveur ne répond plus : ce chiffre n’est plus à jour.':
    'The server is no longer responding: this figure is out of date.',
  '{spent} jetons · hors ligne': '{spent} tokens · offline',
  '{spent} jetons': '{spent} tokens',
  '{n} %': '{n}%',
  // components/MusicButton.tsx
  '{name} : {instrument}': '{name}: {instrument}',
  'Musique d’ambiance : les agents la jouent avec le code qu’ils écrivent':
    'Background music: the agents play it with the code they write',
  'Couper la musique': 'Stop the music',
  'Aucun agent ne travaille : la musique reprendra avec eux.':
    'No agent is working: the music will resume with them.',
  Volume: 'Volume',
  'Régler le volume ou couper la musique. Jouent en ce moment :':
    'Set the volume or stop the music. Playing now:',
  'Régler le volume ou couper la musique. Elle reprend dès qu’un agent travaille':
    'Set the volume or stop the music. It resumes as soon as an agent is working',
  // lib/terminalSocket.ts
  'Connexion perdue': 'Connection lost',
  'Connexion fermée': 'Connection closed',
  // lib/api.ts
  'voix : {status}': 'voice: {status}',
  // lib/music.ts: the instruments, translated by MusicButton
  piano: 'piano',
  harpe: 'harp',
  cor: 'horn',
  violoncelle: 'cello',
  flûte: 'flute',
  violon: 'violin',
  clarinette: 'clarinet',
  célesta: 'celesta',
  'Tant que le directeur est lancé, ce que vous dites va à lui : parlez librement, il vous répond à voix haute. Une phrase qui commence par « commande » reste une commande rapide, comme celles ci-dessus. Réglages > Voix change ce choix, et qui vous écoute : le navigateur ou Whisper.':
    'While the director is running, what you say goes to it: speak freely, it answers aloud. A sentence starting with “command” remains a quick command, like those above. Settings > Voice changes this choice, and who listens to you: the browser or Whisper.',
  'Les équipes juridique, design et marketing proposent des règles métier, avec leur source. Le directeur (sans lui, le chef de projet) vous les présente : répondez oui ou non. Celles que vous validez s’affichent dans la vue « Métier », et les développeurs les suivent.':
    'The legal, design and marketing teams propose business rules, with their source. The director (or the project lead without one) shows them to you: answer yes or no. The ones you approve appear in the “Business” view, and the developers follow them.',
  'La première fois dans un dossier, Claude Code demande s’il peut lui faire confiance : l’agent attend votre réponse dans son terminal.':
    'The first time in a folder, Claude Code asks whether it can trust it: the agent waits for your answer in its terminal.',
  'De l’idée au projet': 'From an idea to a project',
  '« Nouveau projet » demande d’abord si votre idée est prête. Si oui : le suivi (Kanban intégré, Jira ou sans tableau), les équipes, puis le lancement.':
    '“New project” first asks whether your idea is ready. If so: how to follow the work (built-in Kanban, Jira or no board), the teams, then the launch.',
  'Sinon, des agents l’étudient. Suivez-les et répondez-leur sur la page « Idées », dans l’onglet Direction. L’étude conseille les équipes ; ensuite, vous gardez l’idée pour plus tard, demandez un POC ou lancez le projet.':
    'Otherwise, agents study it. Follow them and answer them on the “Ideas” page, in the Direction tab. The study advises the teams; you then keep the idea for later, ask for a proof of concept or launch the project.',
  'Chaque projet créé reçoit une documentation de départ : spec, ADR, feuille de route, runbook, tutoriel et changelog. Le chef de projet propose de la compléter.':
    'Every project created gets starting documentation: spec, ADRs, roadmap, runbook, tutorial and changelog. The project lead offers to fill it in.',
  'Tableau et Jira': 'Board and Jira',
  'Vue « Tableau » : les cartes avancent avec leurs agents, de « Backlog » à « Terminé ». Une carte n’est terminée qu’une fois sa branche fusionnée et ses critères cochés.':
    '“Board” view: the cards move along with their agents, from “Backlog” to “Done”. A card is only done once its branch is merged and its criteria are ticked.',
  'Le chef de projet propose les cartes et le sprint en brouillon au-dessus du tableau : gardez, modifiez ou retirez chaque carte, puis créez-les.':
    'The project lead proposes the cards and the sprint as a draft above the board: keep, edit or remove each card, then create them.',
  'Réglages > Jira connecte votre compte. Le tableau peut suivre un projet Jira ; les écritures demandées par le directeur attendent votre accord.':
    'Settings > Jira connects your account. The board can follow a Jira project; what the director asks to write there waits for your approval.',
  'Langue et apparence': 'Language and appearance',
  'La langue de l’interface (français ou anglais) se choisit sur l’écran d’accueil ou dans Réglages > Apparence, avec le thème. Chaque appareil garde les siens.':
    'The language of the interface (French or English) is chosen on the welcome screen or in Settings > Appearance, with the theme. Each device keeps its own.',
} satisfies Record<string, string>;
