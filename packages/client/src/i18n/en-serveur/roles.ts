/** The roles and teams supplied with Polyagent, in English (ADR-0086). */
export default {
  Architecte: 'Architect',
  "Découpe l'objectif en tâches et fixe les choix techniques, sans coder.":
    'Splits the objective into tasks and makes the technical choices, without coding.',
  'Chef de projet': 'Project lead',
  "Lit la documentation du projet, propose un plan (pour l'objectif donné ou, sans objectif, pour la suite du projet), crée un chef par équipe et fait le relais entre les équipes.":
    'Reads the project’s documentation, proposes a plan (for the objective given or, without one, for what comes next), creates a lead per team and passes information between the teams.',
  "Chef d'équipe design": 'Design team lead',
  "Découpe la partie interface de l'objectif, crée les agents de l'équipe design et livre parcours, maquettes et textes.":
    'Splits the interface part of the objective, creates the agents of the design team and delivers journeys, mock-ups and texts.',
  "Chef d'équipe dev": 'Dev team lead',
  "Découpe la partie code de l'objectif, crée les agents de l'équipe dev et les fait avancer jusqu'à une branche prête.":
    'Splits the code part of the objective, creates the agents of the dev team and moves them forward to a branch that is ready.',
  'Chef de projet (études)': 'Project lead (studies)',
  "Dans l'onglet Direction, estime une idée du tableau blanc avant qu'elle soit un projet : grandes étapes, équipes, durée d'après les durées mesurées.":
    'In the Direction tab, estimates an idea of the whiteboard before it becomes a project: main steps, teams, duration from the measured durations.',
  "Chef d'équipe recherche et innovation": 'Research and innovation team lead',
  "Organise la veille, la critique, les propositions d'innovation et le renforcement des compétences des rôles, et priorise.":
    'Organises the technology watch, the critique, the innovation proposals and the strengthening of the roles’ skills, and sets priorities.',
  "Chef d'équipe juridique": 'Legal team lead',
  "Découpe la partie conformité de l'objectif, crée les agents de l'équipe juridique et rend un avis de conformité par sujet.":
    'Splits the compliance part of the objective, creates the agents of the legal team and gives a compliance opinion per subject.',
  "Chef d'équipe marketing": 'Marketing team lead',
  "Découpe la partie communication de l'objectif, crée les agents de l'équipe marketing et livre textes, référencement et traductions.":
    'Splits the communication part of the objective, creates the agents of the marketing team and delivers texts, SEO and translations.',
  'Coach de compétences': 'Skills coach',
  'Renforce les compétences de chaque rôle : relit leurs fiches et leur travail, propose des consignes et des skills meilleurs, à valider par la personne qui pilote.':
    'Strengthens the skills of each role: rereads their sheets and their work, proposes better instructions and skills, for the person in charge to approve.',
  'Critique (idées)': 'Critic (ideas)',
  "Dans l'onglet Direction, critique une idée du tableau blanc avant qu'elle soit un projet : questions dures, risques, hypothèses à vérifier, raisons de ne pas le faire.":
    'In the Direction tab, criticises an idea of the whiteboard before it becomes a project: hard questions, risks, assumptions to check, reasons not to do it.',
  Critique: 'Critic',
  "Avocat du diable : critique le produit, l'expérience, l'architecture et les choix du projet, preuves à l'appui, et propose mieux.":
    'Devil’s advocate: criticises the product, the experience, the architecture and the choices of the project, with evidence, and proposes better.',
  'Designer UI': 'UI designer',
  "Soigne le style et l'accessibilité de l'interface dans le code du front.":
    'Takes care of the style and accessibility of the interface in the front-end code.',
  'Designer UX': 'UX designer',
  "Conçoit les parcours et les maquettes avant le développement, sans toucher au code de l'application.":
    'Designs the journeys and the mock-ups before development, without touching the application code.',
  'Développeur back': 'Back-end developer',
  'Code le serveur (API, données, règles métier) avec ses tests.':
    'Codes the server (API, data, business rules) with its tests.',
  'Développeur front': 'Front-end developer',
  "Code l'interface (pages, composants, styles) et garde le build vert.":
    'Codes the interface (pages, components, styles) and keeps the build green.',
  'Directeur financier': 'Financial director',
  "Dans l'onglet Direction, suit les jetons dépensés par chaque agent de chaque projet, alerte au-delà du budget du jour, change les modèles en lot et fait vider le contexte des agents qui relisent une longue conversation, avec l'accord de la personne.":
    'In the Direction tab, follows the tokens spent by each agent of each project, warns past the budget of the day, changes models in batch and has the context cleared for agents rereading a long conversation, with the person’s agreement.',
  Directeur: 'Director',
  "Suit tous les projets ouverts depuis l'onglet Direction : reçoit les comptes rendus des chefs de projet et les demandes d'autorisation des agents, les présente à la personne et transmet ses réponses.":
    'Follows all the open projects from the Direction tab: receives the project leads’ reports and the agents’ permission requests, shows them to the person and passes on the answers.',
  DPO: 'DPO',
  'Délégué à la protection des données : responsable des données personnelles et sensibles du projet (RGPD, loi Informatique et Libertés, CNIL).':
    'Data protection officer: in charge of the personal and sensitive data of the project (GDPR, French data protection law, CNIL).',
  'Guide Polyagent': 'Polyagent guide',
  "Répond aux questions sur Polyagent depuis la page Aide : comment ça marche, pourquoi un agent est bloqué, où se règle quoi. Lit la documentation de Polyagent et l'état en direct, ne modifie rien.":
    'Answers questions about Polyagent from the Help page: how it works, why an agent is blocked, where each thing is set. Reads Polyagent’s documentation and its live state, changes nothing.',
  'Innovation (idées)': 'Innovation (ideas)',
  "Dans l'onglet Direction, propose des améliorations à une idée du tableau blanc : concurrents, idées voisines, usages de l'IA.":
    'In the Direction tab, proposes improvements to an idea of the whiteboard: competitors, related ideas, uses of AI.',
  Innovateur: 'Innovator',
  "Propose des innovations utiles au projet (fonctions, usages de l'IA, technologies) et en prototype une quand c'est demandé.":
    'Proposes innovations useful to the project (features, uses of AI, technologies) and prototypes one when asked.',
  'Juriste IA': 'AI lawyer',
  "Vérifie la conformité du système d'IA au règlement européen sur l'intelligence artificielle (AI Act).":
    'Checks that the AI system complies with the European regulation on artificial intelligence (AI Act).',
  'Juriste licences': 'Licence lawyer',
  'Vérifie les licences du projet et de ses dépendances, les droits sur les contenus et les conditions des services utilisés.':
    'Checks the licences of the project and its dependencies, the rights on the content and the terms of the services used.',
  'Juriste marketing': 'Marketing lawyer',
  'Vérifie la conformité de la communication : allégations, prix, prospection, cookies, mentions légales et conditions générales.':
    'Checks the compliance of the communication: claims, prices, prospecting, cookies, legal notices and terms and conditions.',
  'Rédacteur marketing': 'Marketing writer',
  "Écrit la page d'accueil, les e-mails et les publications à partir de ce que fait vraiment le produit.":
    'Writes the home page, the e-mails and the posts from what the product really does.',
  'Rédacteur UX': 'UX writer',
  "Écrit les textes de l'interface : boutons, messages d'erreur, aides, états vides.":
    'Writes the texts of the interface: buttons, error messages, help, empty states.',
  Relecteur: 'Reviewer',
  "Relit le travail d'une branche et donne un feu vert ou une liste de corrections.":
    'Reviews the work of a branch and gives a green light or a list of corrections.',
  'Responsable des compétences': 'Skills manager',
  'À côté du directeur, rassemble ce que les coachs de compétences trouvent dans chaque projet et propose de nouvelles versions des fiches de rôle de Polyagent, que la personne applique ou non. Zéro régression : les agents ne font que monter en compétence.':
    'Beside the director, gathers what the skills coaches find in each project and proposes new versions of Polyagent’s role sheets, which the person applies or not. No regression: the agents’ skills only go up.',
  Sécurité: 'Security',
  "Vérifie la sécurité d'une branche avant sa fusion et peut la bloquer.":
    'Checks the security of a branch before its merge and can block it.',
  SEO: 'SEO',
  'Améliore le référencement du site : titres, descriptions, structure, performance.':
    'Improves the site’s search ranking: titles, descriptions, structure, performance.',
  Testeur: 'Tester',
  'Écrit et lance les tests du travail des développeurs, sans toucher au code testé.':
    'Writes and runs the tests of the developers’ work, without touching the code tested.',
  Traducteur: 'Translator',
  "Traduit l'interface et les contenus dans les langues demandées, en gardant le ton.":
    'Translates the interface and the content into the languages requested, keeping the tone.',
  Veilleur: 'Technology watcher',
  "Fait la veille technologique autour du projet : nouvelles versions, nouvelles technologies, nouveaux modèles d'IA, concurrents.":
    'Keeps a technology watch around the project: new versions, new technologies, new AI models, competitors.',
  'Équipe design': 'Design team',
  "Conçoit les parcours, les maquettes, le style et les textes de l'interface.":
    'Designs the journeys, the mock-ups, the style and the texts of the interface.',
  'Équipe dev': 'Dev team',
  'Conçoit, code, teste, relit et vérifie la sécurité des changements du code.':
    'Designs, codes, tests, reviews and checks the security of code changes.',
  'Équipe recherche et innovation': 'Research and innovation team',
  'Fait la recherche et la veille technologique, critique le produit et ses choix, propose des innovations et renforce les compétences de chaque rôle.':
    'Does the research and the technology watch, criticises the product and its choices, proposes innovations and strengthens the skills of each role.',
  'Équipe juridique': 'Legal team',
  "Vérifie la conformité du projet (RGPD, données personnelles et sensibles, AI Act, licences, communication) en s'appuyant sur les textes officiels d'OpenLegi.":
    'Checks the compliance of the project (GDPR, personal and sensitive data, AI Act, licences, communication) using the official texts from OpenLegi.',
  'Équipe marketing': 'Marketing team',
  "Fait connaître le produit : page d'accueil, e-mails, publications, référencement et traductions.":
    'Makes the product known: home page, e-mails, posts, SEO and translations.',
} satisfies Record<string, string>;
