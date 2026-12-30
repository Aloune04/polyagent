#!/usr/bin/env node
// Serveur MCP « polyagent » : les outils du chef de projet et des chefs d'équipe (équipes,
// agents, création, messages, plan validé, compte rendu au directeur). Il parle au serveur de
// l'IDE par son API HTTP locale (POLYAGENT_URL) et n'a ni fusion, ni push, ni suppression. Un
// chef d'équipe ne voit, ne crée et n'écrit qu'aux agents de son équipe (et à son chef de
// projet). Avec POLYAGENT_OUTILS=direction, les outils du directeur : suivre les projets
// ouverts, écrire à leur chef de projet, transmettre une réponse ; il ne crée aucun agent.
// Avec POLYAGENT_OUTILS=competences, ceux du responsable des compétences : lire le travail des
// coachs de compétences de chaque projet, leur écrire, proposer une nouvelle version d'une
// fiche de rôle (la personne l'applique ou non dans l'IDE). Avec POLYAGENT_OUTILS=guide, ceux
// du guide de la page Aide : lire la documentation de Polyagent et l'état en direct, rien
// d'autre (ADR-0028).
// Transport stdio : un message JSON-RPC par ligne.

import readline from 'node:readline';

const API = (process.env.POLYAGENT_URL ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
/** The agent running this server (a chef), which never messages itself. */
const SELF = process.env.POLYAGENT_AGENT ?? '';
/** Its project among those open in the IDE: every request names it. */
const PROJECT = process.env.POLYAGENT_PROJET ?? '';
/** `direction`: the directeur's tools, over every open project. */
const DIRECTION = process.env.POLYAGENT_OUTILS === 'direction';
/** `competences`: the responsable des compétences' tools, over every open project. */
const COMPETENCES = process.env.POLYAGENT_OUTILS === 'competences';
/** `couts`: the directeur financier's tools, over every open project. */
const COSTS = process.env.POLYAGENT_OUTILS === 'couts';
/** `guide`: the guide of the Aide page, which reads and never acts. */
const GUIDE = process.env.POLYAGENT_OUTILS === 'guide';
/** `idees`: the agents of the Direction tab that study an idea of the whiteboard (ADR-0059). */
const IDEAS = process.env.POLYAGENT_OUTILS === 'idees';
/** `membre`: an agent that is not a chef, which may only ask a question. */
const MEMBER = process.env.POLYAGENT_OUTILS === 'membre';
/** The role of the coachs de compétences, whom the responsable des compétences questions. */
const COACH_ROLE = 'coach-competences';
/** What a coach changes on its branch: role sheets, skills, its notes. */
const COACH_PATHS = ['.polyagent/roles/', '.claude/skills/', 'docs/innovation/'];
/** Diff of one coach given to the responsable, at most. */
const COACH_DIFF_LIMIT = 20_000;

/**
 * Reading the ADRs of a project and proposing their cutting into cards and a first sprint
 * (ADR-0057, part 4): for the chef de projet (its project) and the directeur (`projet` named).
 */
function cuttingTools(withProject) {
  const projet = withProject
    ? {
        projet: {
          type: 'string',
          description: 'Identifiant ou nom du projet (voir l’outil projets).',
        },
      }
    : {};
  const required = withProject ? ['projet'] : [];
  return [
    {
      name: 'lire_adr',
      description:
        "Sans fichier : les ADR du projet (docs/adr/ de sa branche de base) avec leur statut, celles à faire marquées. Avec fichier : le texte d'une ADR, ou de la spec (fichier « spec »).",
      inputSchema: {
        type: 'object',
        properties: {
          ...projet,
          fichier: {
            type: 'string',
            description: 'Nom du fichier de l’ADR, ex. 0012-connexion.md ; ou « spec ».',
          },
        },
        required,
      },
    },
    {
      name: 'proposer_decoupage',
      description:
        "Propose un découpage des ADR à faire en cartes, et un premier sprint : un brouillon au-dessus du tableau. La personne garde, modifie ou retire chaque carte, puis crée les cartes. Une carte = un travail livrable en une tâche d'agent, avec des critères vérifiables. Un nouveau découpage remplace le précédent.",
      inputSchema: {
        type: 'object',
        properties: {
          ...projet,
          cartes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titre: { type: 'string' },
                description: { type: 'string' },
                criteres: { type: 'array', items: { type: 'string' } },
                equipe: { type: 'string', description: 'Identifiant de l’équipe (dev, design…).' },
                difficulte: { type: 'integer', minimum: 1, maximum: 4 },
                adr: { type: 'string', description: 'Fichier de l’ADR d’origine.' },
                sprint: { type: 'boolean', description: 'Proposée pour le premier sprint.' },
              },
              required: ['titre'],
            },
          },
          sprint: {
            type: 'object',
            properties: {
              objectif: { type: 'string' },
              jours: { type: 'integer', minimum: 1, maximum: 30, description: '14 par défaut.' },
            },
            required: ['objectif'],
          },
        },
        required: [...required, 'cartes'],
      },
    },
  ];
}

/**
 * Reading an idea of the whiteboard and writing one's part of its study (ADR-0059): for the
 * agents of the Direction tab.
 */
function studyTools() {
  return [
    {
      name: 'lire_idee',
      description:
        "Une idée du tableau blanc : son titre, ses post-its, l'étude déjà écrite partie par partie, et les durées mesurées des tâches par difficulté. Sans idee : la liste des idées et leur état.",
      inputSchema: {
        type: 'object',
        properties: { idee: { type: 'string', description: 'Identifiant de l’idée (i…).' } },
      },
    },
    {
      name: 'ecrire_etude',
      description:
        "Écrit ta partie de l'étude d'une idée, en Markdown (une page au plus) : chef (étapes, équipes, durée), finances (coût, budget), competences (rôles), innovation (améliorations), critique (questions, risques). La réécrire la remplace.",
      inputSchema: {
        type: 'object',
        properties: {
          idee: { type: 'string', description: 'Identifiant de l’idée.' },
          partie: {
            type: 'string',
            enum: ['chef', 'finances', 'competences', 'innovation', 'critique'],
          },
          texte: { type: 'string', description: 'Ta partie, en Markdown.' },
          equipes: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['dev', 'design', 'marketing', 'juridique', 'innovation'],
            },
            description:
              'Partie chef seulement : les équipes dont le projet a besoin, elles seules. La personne les retrouve cochées au lancement.',
          },
        },
        required: ['idee', 'partie', 'texte'],
      },
    },
  ];
}

const STUDY_NAMES = {
  chef: 'Étapes, équipes, durée',
  finances: 'Coût',
  competences: 'Compétences',
  innovation: 'Améliorations',
  critique: 'Critique',
};

const studyHandlers = {
  async lire_idee({ idee }) {
    if (!idee) {
      const board = await api('/idees', undefined, '');
      if (board.ideas.length === 0) return 'Aucune idée sur le tableau blanc.';
      return board.ideas
        .map(
          (i) =>
            `- ${i.id} : « ${i.title} », ${i.status === 'etude' ? 'étude en cours' : i.status === 'etudiee' ? 'étudiée' : 'brouillon'}`,
        )
        .join('\n');
    }
    const { idea, notes, durations } = await api(
      `/idees/idees/${encodeURIComponent(String(idee).trim())}`,
      undefined,
      '',
    );
    const lines = [`Idée « ${idea.title} » (${idea.id})`, '', 'Post-its :'];
    lines.push(
      ...(notes.length ? notes.map((n) => `- ${n.text.replace(/\s+/g, ' ')}`) : ['- aucun']),
    );
    lines.push(
      '',
      durations.length
        ? `Durées mesurées (médiane du travail d'un agent) : ${durations.map((d) => `difficulté ${d.difficulty} ~${hoursText(d.ms)} (${d.samples} tâches)`).join(', ')}.`
        : 'Pas encore de durées mesurées : donne un ordre de grandeur.',
    );
    if (idea.study) {
      for (const part of idea.study.parts) {
        const w = idea.study.written[part];
        lines.push(
          '',
          `## ${STUDY_NAMES[part]} (${part})`,
          w ? `${w.text}\n(par ${w.by})` : 'Pas encore écrite.',
        );
      }
    }
    return lines.join('\n');
  },

  async ecrire_etude({ idee, partie, texte, equipes }) {
    if (!idee || !partie || !texte) throw new Error('Il faut l’idée, la partie et le texte.');
    const idea = await api(
      `/idees/idees/${encodeURIComponent(String(idee).trim())}/etude/${encodeURIComponent(String(partie))}`,
      {
        method: 'POST',
        body: JSON.stringify({ agent: SELF, texte, equipes }),
      },
    );
    const left = idea.study.parts.filter((p) => !idea.study.written[p]);
    return `Partie « ${partie} » écrite pour l'idée « ${idea.title} ».${left.length ? ` Reste : ${left.join(', ')}.` : ' L’étude est complète : le directeur est prévenu.'}`;
  },
};

/** « 2 h 05 » for an estimate in milliseconds. */
function hoursText(ms) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** The ADRs of a project, or the text of one of them (or of the spec). */
async function readAdr(project, fichier) {
  if (!fichier) {
    const adrs = await api('/project/adr', undefined, project);
    if (adrs.length === 0) return 'Aucune ADR dans docs/adr/ sur la branche de base.';
    const todo = adrs.filter((a) => a.todo).length;
    return [
      `${adrs.length} ADR, ${todo} à faire :`,
      ...adrs.map((a) => `- ${a.todo ? '[à faire] ' : ''}${a.file} : ${a.title} (${a.status})`),
    ].join('\n');
  }
  const name = String(fichier).trim();
  const chemin = /^spec(\.md)?$/i.test(name)
    ? 'docs/spec.md'
    : `docs/adr/${name.replace(/^.*[\\/]/, '')}`;
  const file = await api(
    `/fichiers/contenu?chemin=${encodeURIComponent(chemin)}`,
    undefined,
    project,
  );
  if (file.content === undefined) return `${chemin} : fichier binaire ou trop gros.`;
  return file.content.length > 40_000
    ? `${file.content.slice(0, 40_000)}\n[… coupé]`
    : file.content;
}

/** The cards as the server takes them. */
function draftBody(cartes, sprint) {
  if (!Array.isArray(cartes)) throw new Error('cartes : une liste.');
  return {
    cartes: cartes.map((c) => ({
      title: c.titre,
      description: c.description,
      criteria: c.criteres ?? [],
      team: c.equipe,
      difficulty: c.difficulte,
      adr: c.adr,
      inSprint: c.sprint === true,
    })),
    ...(sprint ? { sprint: { goal: sprint.objectif, days: sprint.jours ?? 14 } } : {}),
  };
}

/** The draft in a few lines: its cards, and what the sprint holds against its length. */
function draftText(draft, name) {
  const inSprint = draft.cards.filter((c) => c.inSprint);
  const known = inSprint.filter((c) => c.estimateMs);
  const lines = [
    `Brouillon de ${draft.cards.length} cartes posé sur le tableau de ${name} : la personne les garde, modifie ou retire, puis crée les cartes.`,
    ...draft.cards.map(
      (c) =>
        `- ${c.inSprint ? '[sprint] ' : ''}${c.title}${c.team ? ` (${c.team})` : ''}${c.difficulty ? `, difficulté ${c.difficulty}` : ''}${c.estimateMs ? `, ~${hoursText(c.estimateMs)}` : ''}`,
    ),
  ];
  if (draft.sprint) {
    lines.push(
      `Sprint : ${draft.sprint.goal}, ${draft.sprint.days} jours, ${inSprint.length} carte(s)` +
        (known.length
          ? `, ~${hoursText(known.reduce((t, c) => t + c.estimateMs, 0))} de travail d’agent mesuré pour ${known.length} d’entre elles.`
          : ' (pas encore de durées mesurées pour estimer).'),
    );
  }
  return lines.join('\n');
}

const TOOLS = [
  {
    name: 'equipes',
    description:
      "Liste les équipes et leurs rôles : pour chaque rôle, son identifiant, ce qu'il fait, son IA et son modèle. Pour chaque équipe, dans quel cas l'appeler et celles à finir avant.",
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'agents',
    description:
      'Liste les agents en cours (ceux de ton équipe pour un chef d’équipe) : identifiant, rôle, tâche, état (travaille, attend une réponse et sa question, au repos), build, fichiers modifiés, commits prêts à fusionner, branche.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'creer_agent',
    description:
      "Crée un agent : une branche git et un terminal où son IA démarre avec les consignes de son rôle et la tâche. Le chef de projet crée les chefs d'équipe, un chef d'équipe les agents de son équipe. Seulement une fois le plan validé.",
    inputSchema: {
      type: 'object',
      properties: {
        role: {
          type: 'string',
          description: 'Identifiant du rôle (voir `equipes`), par exemple dev-front.',
        },
        nom: { type: 'string', description: 'Nom court de l’agent, par exemple « Contact ».' },
        tache: {
          type: 'string',
          description:
            'Tâche précise et vérifiable : fichiers ou dossiers concernés, résultat attendu.',
        },
        etape: {
          type: 'string',
          description:
            "Identifiant de l'étape du plan publié (voir publier_plan). Sans lui, l'agent prend l'étape de son chef.",
        },
        carte: {
          type: 'string',
          description:
            "Identifiant de la carte du tableau sur laquelle l'agent travaille (voir tableau). Sans elle, celle du plan de son étape, sinon celle de son chef. Un membre d'équipe sans carte est refusé quand le projet a des cartes.",
        },
        difficulte: {
          type: 'integer',
          enum: [1, 2, 3, 4],
          description:
            "Difficulté de la tâche, qui choisit le modèle : 1 mécanique (1 ou 2 fichiers connus : renommage, coquille), 2 fonctionnalité bornée (schéma tranché : écran, route CRUD), 3 plusieurs modules, sécurité, juridique ou migration, 4 décision d'architecture, ambiguïté ou relecture finale. Critères : fichiers et modules touchés, ADR déjà écrit, risque (données, droits, argent), décider plutôt qu'exécuter. Les relectures juridiques, de sécurité et d'architecture sont de niveau 4.",
        },
        justification: {
          type: 'string',
          description: 'Une phrase qui explique la difficulté choisie.',
        },
        ia: {
          type: 'string',
          description:
            "Facultatif : identifiant d'une IA de « Mes IA » de la personne, à la place de celle choisie par Polyagent.",
        },
        modele: {
          type: 'string',
          description:
            "Facultatif : modèle à la place de celui de la grille pour cette difficulté. Plus fort que la grille, la personne est prévenue ; un modèle de pointe (comme Fable), ou le niveau 4 une fois le budget du jour dépassé, attend son « oui » et l'agent part en attendant avec le modèle de la grille. Réserve la pointe à ce que le niveau 4 n'a pas su faire.",
        },
        raison_modele: {
          type: 'string',
          description:
            'Avec `modele` : une phrase qui dit pourquoi ce modèle plutôt que la grille.',
        },
      },
      required: ['role', 'nom', 'tache'],
    },
  },
  {
    name: 'publier_plan',
    description:
      "Publie le plan que la personne vient de valider (après son « oui »), avant de créer les agents : l'IDE dessine ses étapes dans le schéma et suit leur avancement. Un nouveau plan remplace le précédent. Réservé au chef de projet.",
    inputSchema: {
      type: 'object',
      properties: {
        objectif: { type: 'string', description: 'L’objectif du plan, en une phrase.' },
        carte: {
          type: 'string',
          description:
            'Identifiant de la carte du tableau que le plan réalise, quand la personne a démarré une carte. Ses agents y sont alors rattachés.',
        },
        etapes: {
          type: 'array',
          description: 'Les étapes dans l’ordre du travail, une par équipe ou par livrable.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Identifiant court : e1, e2… ou maquettes.' },
              titre: { type: 'string', description: 'Ce que livre l’étape, en une ligne.' },
              equipe: { type: 'string', description: 'Équipe de l’étape (voir equipes).' },
              depend_de: {
                type: 'array',
                items: { type: 'string' },
                description: 'Identifiants des étapes à finir avant celle-ci.',
              },
              fichiers: {
                type: 'array',
                items: { type: 'string' },
                description:
                  "Fichiers de l'application que l'étape crée ou modifie, par exemple src/pages/Contact.tsx.",
              },
            },
            required: ['titre'],
          },
        },
      },
      required: ['objectif', 'etapes'],
    },
  },
  {
    name: 'tableau',
    description:
      'Le tableau agile du projet : ses cartes par colonne (Backlog, À faire, En cours, Tests, Relecture, À valider, Terminé), avec leur identifiant, leurs critères d’acceptation (cochés ou non) et leurs agents, et le sprint en cours. Réservé au chef de projet.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'demarrer_carte',
    description:
      'Prend une carte du sprint (ou du Backlog) pour la faire : elle passe dans « À faire » et tu reçois son contenu et ses critères. Fais ensuite un plan pour elle, publie-le avec sa carte et crée ses agents avec carte. Réservé au chef de projet.',
    inputSchema: {
      type: 'object',
      properties: {
        carte: { type: 'string', description: 'Identifiant de la carte (voir tableau).' },
      },
      required: ['carte'],
    },
  },
  {
    name: 'creer_carte',
    description:
      'Ajoute une carte au tableau agile (Backlog par défaut) : un travail à faire plus tard, avec ses critères d’acceptation. Réservé au chef de projet.',
    inputSchema: {
      type: 'object',
      properties: {
        titre: { type: 'string', description: 'Ce que livre la carte, en une ligne.' },
        description: { type: 'string', description: 'Le contexte utile, facultatif.' },
        criteres: {
          type: 'array',
          items: { type: 'string' },
          description: 'Ce qui doit être vrai à la fin, une phrase vérifiable par critère.',
        },
        priorite: { type: 'string', enum: ['haute', 'normale', 'basse'] },
        equipe: { type: 'string', description: 'Équipe concernée (voir equipes).' },
        colonne: { type: 'string', enum: ['backlog', 'todo'], description: 'backlog par défaut.' },
      },
      required: ['titre'],
    },
  },
  ...cuttingTools(false),
  {
    name: 'proposer_criteres',
    description:
      'Remplace les critères d’acceptation d’une carte (ceux qui restent gardent leur coche). Tu ne coches jamais un critère : c’est la personne, après avoir vu le résultat. Réservé au chef de projet.',
    inputSchema: {
      type: 'object',
      properties: {
        carte: { type: 'string', description: 'Identifiant de la carte (voir tableau).' },
        criteres: { type: 'array', items: { type: 'string' } },
      },
      required: ['carte', 'criteres'],
    },
  },
  {
    name: 'message_agent',
    description:
      "Écrit un message dans le terminal d'un agent, comme si on le tapait : réponse à sa question (« oui », « non », le numéro d'un choix de son menu ou une phrase), consigne, relais ou compte rendu à ton chef.",
    inputSchema: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
        texte: { type: 'string', description: 'Le message, en une phrase complète.' },
      },
      required: ['agent', 'texte'],
    },
  },
  {
    name: 'fermer_agent',
    description:
      "Ferme (supprime) un agent dont le travail est fini : sa branche est fusionnée, sans commit ni fichier modifié en attente, il est au repos et sans question. Son dossier, sa branche et sa conversation disparaissent. Refusé pour un agent pas fini, un chef, ou un agent qui n'est pas dans ton équipe (le chef de projet peut tous les fermer).",
    inputSchema: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
      },
      required: ['agent'],
    },
  },
  {
    name: 'nouvelle_tache',
    description:
      "Donne une nouvelle tâche à un agent qui a fini la sienne, avec un contexte propre : il écrit sa passation, sa session est vidée, puis il relit sa fiche, sa passation et la nouvelle tâche. Moins cher qu'un message qui s'ajoute à une longue conversation, et sans créer d'agent.",
    inputSchema: {
      type: 'object',
      properties: {
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
        tache: { type: 'string', description: 'La nouvelle tâche, précise et vérifiable.' },
        etape: {
          type: 'string',
          description:
            'Identifiant de l’étape du plan de cette tâche, si elle change. Refusée si l’étape est celle d’une autre équipe que l’agent.',
        },
        carte: {
          type: 'string',
          description:
            "Identifiant de la carte de cette tâche (voir tableau), dès qu'elle change : le tableau suit alors l'agent sur cette carte. Demandée quand la carte de l'agent est déjà à valider ou terminée.",
        },
      },
      required: ['agent', 'tache'],
    },
  },
  {
    name: 'vider_mon_contexte',
    description:
      "Vide ta propre session, après une étape du plan finie : écris d'abord ta passation dans .polyagent/passation.md (plan, étape, agents et leurs branches, décisions, ce qui reste), puis appelle cet outil et termine ton tour. Polyagent te redonne ta fiche, ta tâche et ta passation.",
  },
  {
    name: 'rendre_compte',
    description:
      "Chef de projet seulement : écrit un compte rendu court au directeur de l'onglet Direction (étape finie, blocage, branche prête à fusionner, décision à prendre), tout de suite ou dès qu'il est libre. Refusé s'il n'y a pas de directeur.",
    inputSchema: {
      type: 'object',
      properties: {
        texte: { type: 'string', description: 'Le compte rendu, en une phrase complète.' },
      },
      required: ['texte'],
    },
  },
];

const PROJECT_PARAM = {
  type: 'string',
  description: 'Identifiant ou nom du projet (voir l’outil projets).',
};

/** The directeur's tools: it follows the projects and talks to their chefs, nothing more. */
const DIRECTION_TOOLS = [
  {
    name: 'projets',
    description:
      'Les projets ouverts dans Polyagent : pour chacun, son état, son plan, son chef de projet (ce qu’il fait, son dernier message), ses agents, ceux qui attendent une réponse et s’il est à l’arrêt.',
  },
  {
    name: 'preparer_projet',
    description:
      "Prépare un projet ouvert (ADR-0057) : ses équipes et le projet Jira qu'il suit. Sans equipes ni jira, montre l'état : équipes cochées, celles proposées, projet Jira suivi. Demande d'abord à la personne (une question à la fois, avec ta réponse proposée), puis règle ce qu'elle a choisi. N'écrit rien dans Jira.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        equipes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Identifiants des équipes choisies par la personne (toutes, pas un ajout).',
        },
        jira: {
          type: 'string',
          description:
            'Clé du projet Jira à suivre (voir jira_projets) ; « aucun » pour ne plus en suivre.',
        },
        fini: {
          type: 'boolean',
          description:
            'true : la personne ne veut rien régler de plus ; le bandeau « Projet à préparer » disparaît.',
        },
      },
      required: ['projet'],
    },
  },
  {
    name: 'jira_projets',
    description:
      'Les projets du site Jira de la personne (clé, nom, type). Avec projet, marque celui dont le nom ressemble à ce projet Polyagent, à proposer en premier. Lecture seule.',
    inputSchema: { type: 'object', properties: { projet: PROJECT_PARAM } },
  },
  {
    name: 'jira_creer_projet',
    description:
      "Crée un projet Jira (Scrum ou Kanban). Attend toujours le « oui » de la personne dans Polyagent, même en écriture automatique. Il faut un compte administrateur Jira : s'il est refusé, propose de suivre un projet existant.",
    inputSchema: {
      type: 'object',
      properties: {
        cle: {
          type: 'string',
          description: 'Clé du projet : 2 à 10 lettres ou chiffres, ex. COC.',
        },
        nom: { type: 'string', description: 'Nom du projet.' },
        modele: { type: 'string', enum: ['scrum', 'kanban'], description: 'scrum par défaut.' },
        projet: PROJECT_PARAM,
      },
      required: ['cle', 'nom'],
    },
  },
  {
    name: 'jira_ticket',
    description:
      'Crée un ticket dans projet_jira, ou modifie les champs donnés du ticket cle. Attend le « oui » de la personne, sauf si elle a coché « Écritures automatiques » pour le projet Polyagent donné, qui suit ce projet Jira. Jamais de suppression.',
    inputSchema: {
      type: 'object',
      properties: {
        projet_jira: { type: 'string', description: 'Clé du projet Jira, pour un nouveau ticket.' },
        cle: {
          type: 'string',
          description: 'Clé du ticket à modifier, ex. COC-12 ; absent : nouveau ticket.',
        },
        titre: { type: 'string' },
        description: { type: 'string', description: 'En Markdown.' },
        criteres: {
          type: 'array',
          items: { type: 'string' },
          description: "Critères d'acceptation, un par élément.",
        },
        priorite: {
          type: 'string',
          description: 'Nom de priorité Jira : Highest, High, Medium, Low…',
        },
        etiquettes: { type: 'array', items: { type: 'string' } },
        projet: PROJECT_PARAM,
      },
    },
  },
  {
    name: 'jira_sprint',
    description:
      "Crée un sprint sur le tableau Scrum d'un projet Jira et y place des tickets. Attend le « oui » de la personne, sauf écriture automatique. Un tableau Kanban n'a pas de sprint.",
    inputSchema: {
      type: 'object',
      properties: {
        projet_jira: { type: 'string', description: 'Clé du projet Jira.' },
        nom: { type: 'string', description: 'Nom du sprint, ex. Sprint 1.' },
        objectif: { type: 'string' },
        debut: { type: 'string', description: 'AAAA-MM-JJ' },
        fin: { type: 'string', description: 'AAAA-MM-JJ' },
        tickets: { type: 'array', items: { type: 'string' }, description: 'Clés des tickets.' },
        projet: PROJECT_PARAM,
      },
      required: ['projet_jira', 'nom'],
    },
  },
  ...cuttingTools(true),
  {
    name: 'idees',
    description:
      'Le tableau blanc des idées de la personne, avant tout projet (ADR-0059) : chaque idée avec ses post-its, puis les post-its pas encore rangés.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'ajouter_note',
    description:
      "Pose un post-it sur le tableau blanc des idées : une idée de la personne que tu notes pour elle, ou une remarque. Avec idee (titre ou identifiant), il rejoint cette idée, créée si elle n'existe pas.",
    inputSchema: {
      type: 'object',
      properties: {
        texte: { type: 'string', description: 'Le post-it, court : une phrase ou deux.' },
        idee: { type: 'string', description: 'Titre ou identifiant de l’idée.' },
      },
      required: ['texte'],
    },
  },
  ...studyTools(),
  {
    name: 'sprint',
    description:
      "Le sprint en cours d'un projet : objectif, jours restants, ses cartes par colonne (Backlog, À faire, En cours, Tests, Relecture, À valider, Terminé) avec leurs agents, leurs critères cochés, leurs retours, et les cartes bloquées avec la raison.",
    inputSchema: { type: 'object', properties: { projet: PROJECT_PARAM }, required: ['projet'] },
  },
  {
    name: 'clore_sprint',
    description:
      "Clôt le sprint en cours d'un projet, après la revue et le « oui » de la personne. Ses cartes non terminées restent dans leur colonne, hors sprint.",
    inputSchema: { type: 'object', properties: { projet: PROJECT_PARAM }, required: ['projet'] },
  },
  {
    name: 'point_projet',
    description:
      "Le détail d'un projet : son plan étape par étape et chacun de ses agents (rôle, tâche, état, build, branche).",
    inputSchema: {
      type: 'object',
      properties: { projet: PROJECT_PARAM },
      required: ['projet'],
    },
  },
  {
    name: 'temps',
    description:
      "Où part le temps d'un projet ouvert (ou de tous) : par jour, la part du temps passée à attendre la personne, le délai médian entre « prête à fusionner » et la fusion, les tâches fusionnées ; puis les attentes en cours, la plus ancienne en premier.",
    inputSchema: { type: 'object', properties: { projet: PROJECT_PARAM } },
  },
  {
    name: 'message_chef',
    description:
      "Écrit au chef de projet d'un projet, dans son terminal : consigne, question, priorité, réponse à son compte rendu.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        texte: { type: 'string', description: 'Le message, en une phrase complète.' },
      },
      required: ['projet', 'texte'],
    },
  },
  {
    name: 'lancer_chef',
    description:
      "Lance le chef de projet d'un projet né d'une idée, une fois le projet préparé avec la personne (Jira, équipes). Il part avec la tâche gardée au lancement de l'idée, et ta consigne si tu en donnes une. Refusé si le projet a déjà un chef de projet.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        consigne: {
          type: 'string',
          description:
            "Ce que tu ajoutes à sa tâche : choix de la personne, priorité, point d'attention.",
        },
      },
      required: ['projet'],
    },
  },
  {
    name: 'reveiller_agent',
    description:
      "Rouvre le terminal d'un agent en veille et relance son IA sur sa conversation. À faire avant de lui confier du travail ; un agent éveillé n'a pas besoin de cet outil.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
      },
      required: ['projet', 'agent'],
    },
  },
  {
    name: 'fermer_agent',
    description:
      'Ferme (supprime) un agent dont le travail est fini : sa branche est fusionnée, sans commit ni fichier modifié en attente, il est au repos et sans question. Son dossier, sa branche et sa conversation disparaissent. Refusé pour un agent pas fini ou un chef.',
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
      },
      required: ['projet', 'agent'],
    },
  },
  {
    name: 'repondre_agent',
    description:
      "Transmet à un agent la réponse de la personne à sa demande : « oui », « non », le numéro d'un choix de son menu ou sa phrase, telle quelle.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
        texte: { type: 'string', description: 'La réponse de la personne.' },
      },
      required: ['projet', 'agent', 'texte'],
    },
  },
  {
    name: 'decider_seul',
    description:
      "Autonomie seulement (la personne l'a activée sur ce projet) : réponds toi-même à un agent ou au chef de projet, selon les cartes en place. Ta décision et sa raison vont dans le journal que la personne lira. Refusé hors autonomie et pour ce qui reste à la personne (fusion, push, suppression, mise en ligne, dépense, clés, données personnelles, règles métier).",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
        reponse: {
          type: 'string',
          description:
            'Ta réponse : une phrase claire, ou le numéro du choix, « oui » ou « non » pour un menu.',
        },
        raison: { type: 'string', description: 'Pourquoi, en une phrase simple pour la personne.' },
        question: {
          type: 'string',
          description:
            'Pour un chef de projet qui demande une décision dans son compte rendu : la question à laquelle tu réponds.',
        },
      },
      required: ['projet', 'agent', 'reponse', 'raison'],
    },
  },
  {
    name: 'creer_cartes_autonomie',
    description:
      "Autonomie avec tes propres cartes seulement (la personne a donné un but et des critères de fin, voir point_projet) : crée des cartes dans « À faire », une par tâche d'agent. Donne en une fois toutes celles de la vague. Chacune sert un critère de fin et a ses critères d'acceptation, sinon elle est refusée. Dix cartes ouvertes au plus sur le tableau. Un sujet réservé à la personne (mise en ligne, dépense, suppression, clés, données personnelles, règles métier…) n'est pas créé : il lui est proposé en brouillon. Demande ensuite au chef de projet de suivre les cartes créées (message_chef). Tu ne coches jamais un critère.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        cartes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              titre: { type: 'string', description: 'Ce que livre la carte, en une ligne.' },
              description: { type: 'string', description: 'Ce qu’il faut savoir pour la faire.' },
              criteres: {
                type: 'array',
                items: { type: 'string' },
                description: 'Critères d’acceptation, vérifiables.',
              },
              critere_de_fin: {
                type: 'integer',
                description: 'Numéro du critère de fin que la carte sert (voir point_projet).',
              },
              equipe: { type: 'string', description: 'Équipe qui la réalise.' },
              difficulte: { type: 'integer', description: 'De 1 (simple) à 4 (difficile).' },
              priorite: { type: 'string', enum: ['haute', 'normale', 'basse'] },
            },
            required: ['titre', 'criteres', 'critere_de_fin'],
          },
        },
      },
      required: ['projet', 'cartes'],
    },
  },
  {
    name: 'parler',
    description:
      "Dit une phrase à voix haute à la personne, avec tes mots (une ou deux phrases, 300 caractères au plus) : une fin de travail, un rapport en résumé, un point d'attention. Avec attendre_reponse à true, c'est une question : le micro s'ouvre et sa réponse arrive dans ton terminal. La page ne le lit que si la personne a coché « Annonces vocales ». Ne l'utilise pas pour ce qui doit rester écrit (listes, chemins, code).",
    inputSchema: {
      type: 'object',
      properties: {
        texte: {
          type: 'string',
          description: 'Ce qu’il faut dire, en phrases courtes et simples.',
        },
        attendre_reponse: {
          type: 'boolean',
          description: 'true : tu poses une question, la réponse parlée de la personne te revient.',
        },
      },
      required: ['texte'],
    },
  },
];

const ROLE_PARAM = {
  type: 'string',
  description: 'Identifiant du rôle (voir l’outil fiches), par exemple dev-front.',
};

/**
 * The responsable des compétences' tools: the work of the coachs de compétences, the versions
 * of the role sheets, a proposal. Applying one is the person's, in the IDE.
 */
const COMPETENCES_TOOLS = [
  DIRECTION_TOOLS.find((t) => t.name === 'projets'),
  ...studyTools(),
  {
    name: 'travail_coachs',
    description:
      "Pour chaque projet ouvert (ou celui donné), ses coachs de compétences : leur état, leur tâche et ce qu'ils ont changé sur leur branche dans les fiches de rôle (.polyagent/roles/), les skills (.claude/skills/) et leurs notes (docs/innovation/).",
    inputSchema: { type: 'object', properties: { projet: PROJECT_PARAM } },
  },
  {
    name: 'message_coach',
    description:
      "Écrit à un coach de compétences d'un projet, dans son terminal : question sur ce qu'il a vu, preuve demandée, nouvelle tâche.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        agent: {
          type: 'string',
          description: 'Identifiant ou nom du coach ; sans lui, le seul coach du projet.',
        },
        texte: { type: 'string', description: 'Le message, en une phrase complète.' },
      },
      required: ['projet', 'texte'],
    },
  },
  DIRECTION_TOOLS.find((t) => t.name === 'message_chef'),
  {
    name: 'fiches',
    description:
      'Les fiches de rôle de Polyagent : pour chaque rôle, la version en usage et les versions proposées, appliquées, refusées ou retirées, avec leur raison et leur auteur.',
  },
  {
    name: 'lire_fiche',
    description:
      "Le texte d'une version d'une fiche de rôle (sans version : celle en usage) et ce qu'elle change par rapport à celle en usage.",
    inputSchema: {
      type: 'object',
      properties: {
        role: ROLE_PARAM,
        version: { type: 'number', description: 'Numéro de version ; 0 : la fiche d’origine.' },
      },
      required: ['role'],
    },
  },
  {
    name: 'proposer_fiche',
    description:
      "Propose une nouvelle version d'une fiche de rôle de Polyagent : le fichier entier (en-tête entre ---, puis les consignes), mêmes outils. Elle attend la personne, qui l'applique ou la refuse dans l'IDE ; une fiche appliquée vaut pour les agents créés ensuite.",
    inputSchema: {
      type: 'object',
      properties: {
        role: ROLE_PARAM,
        texte: { type: 'string', description: 'La fiche entière, au format des fiches.' },
        raison: {
          type: 'string',
          description:
            'Le problème constaté (projet, agent, preuve), le changement, l’effet attendu et ce qui pourrait se dégrader.',
        },
      },
      required: ['role', 'texte', 'raison'],
    },
  },
  {
    name: 'taches_reference',
    description:
      "Les tâches de référence d'un rôle (1 à 3), que chaque nouvelle version de sa fiche refait au banc d'essai. Sans `taches` : les lit ; avec : les remplace.",
    inputSchema: {
      type: 'object',
      properties: {
        role: ROLE_PARAM,
        taches: {
          type: 'array',
          description: 'Les tâches, dans un projet ouvert réel : petites, précises, vérifiables.',
          items: {
            type: 'object',
            properties: {
              titre: { type: 'string', description: 'En quelques mots.' },
              tache: { type: 'string', description: 'La tâche, comme un chef la donnerait.' },
              criteres: {
                type: 'string',
                description: "Ce qu'a un bon résultat, critère par critère.",
              },
            },
            required: ['titre', 'tache', 'criteres'],
          },
        },
      },
      required: ['role'],
    },
  },
  {
    name: 'lancer_banc',
    description:
      "Lance le banc d'essai d'une version proposée dans un projet ouvert : pour chaque tâche de référence, un agent avec la fiche en usage (A) et un avec la version proposée (B), même tâche, même IA.",
    inputSchema: {
      type: 'object',
      properties: {
        role: ROLE_PARAM,
        version: { type: 'number', description: 'La version proposée.' },
        projet: PROJECT_PARAM,
      },
      required: ['role', 'version', 'projet'],
    },
  },
  {
    name: 'resultat_banc',
    description:
      "Le travail des agents du banc d'essai d'une version, A et B tâche par tâche : état, build, commits et diff de leur branche.",
    inputSchema: {
      type: 'object',
      properties: { role: ROLE_PARAM, version: { type: 'number' } },
      required: ['role', 'version'],
    },
  },
  {
    name: 'noter_banc',
    description:
      "Donne le verdict du banc d'essai une fois A et B finis : la version proposée est « meilleure », « egale » ou « moins-bonne » que celle en usage. Leur travail est gardé avec la version et les agents du banc quittent le projet. La personne n'applique qu'une version meilleure ou égale.",
    inputSchema: {
      type: 'object',
      properties: {
        role: ROLE_PARAM,
        version: { type: 'number' },
        verdict: { type: 'string', enum: ['meilleure', 'egale', 'moins-bonne'] },
        details: {
          type: 'string',
          description: 'Tâche par tâche et critère par critère, ce que A et B ont fait.',
        },
      },
      required: ['role', 'version', 'verdict', 'details'],
    },
  },
];

/**
 * The directeur financier's tools: the tokens of every agent, models changed in batch,
 * contexts emptied between two tasks.
 */
const COSTS_TOOLS = [
  DIRECTION_TOOLS.find((t) => t.name === 'projets'),
  ...studyTools(),
  {
    name: 'consommation',
    description:
      'Les jetons de chaque agent de chaque projet ouvert (ou de celui donné) : modèle, jetons pondérés du jour et au total, taille du contexte actuel, nombre de remises à zéro, et le budget du jour.',
    inputSchema: { type: 'object', properties: { projet: PROJECT_PARAM } },
  },
  {
    name: 'changer_modeles',
    description:
      "Change le modèle de plusieurs agents à la fois : ceux qui répondent à tous les filtres donnés (projet, équipe, rôle, ou agents nommés). Claude Code change tout de suite (/model) ; les autres IA au prochain lancement. Seulement après l'accord de la personne.",
    inputSchema: {
      type: 'object',
      properties: {
        modele: { type: 'string', description: 'Le modèle : opus, sonnet, haiku…' },
        projet: PROJECT_PARAM,
        equipe: { type: 'string', description: 'Identifiant ou nom de l’équipe.' },
        role: { type: 'string', description: 'Identifiant ou nom du rôle.' },
        agents: {
          type: 'array',
          items: { type: 'string' },
          description: 'Agents nommés un par un, « projet/agent ».',
        },
      },
      required: ['modele'],
    },
  },
  {
    name: 'vider_contexte',
    description:
      "Vide le contexte d'un agent qui a fini une tâche ou une étape : il écrit sa passation, sa session est vidée, puis il relit sa fiche, sa passation et sa tâche (ou la nouvelle donnée). Pas pendant un travail en cours. Seulement après l'accord de la personne.",
    inputSchema: {
      type: 'object',
      properties: {
        projet: PROJECT_PARAM,
        agent: { type: 'string', description: 'Identifiant ou nom de l’agent.' },
        tache: { type: 'string', description: 'Une nouvelle tâche ; sans elle, la même continue.' },
      },
      required: ['projet', 'agent'],
    },
  },
  DIRECTION_TOOLS.find((t) => t.name === 'message_chef'),
];

/** Reporting to the directeur, for the directeur financier and the responsable des compétences. */
const REPORT_TOOL = {
  name: 'rendre_compte',
  description:
    "Écrit un compte rendu court au directeur, dans son terminal, tout de suite ou dès qu'il est libre : ce que tu as constaté, proposé ou fait, et ce qui attend la personne.",
  inputSchema: {
    type: 'object',
    properties: {
      texte: { type: 'string', description: 'Le compte rendu, en une phrase complète.' },
    },
    required: ['texte'],
  },
};
COMPETENCES_TOOLS.push(REPORT_TOOL);
COSTS_TOOLS.push(REPORT_TOOL);

/** The tool of an agent without a chef's tools: asking its chef, or the person, a question. */
const MEMBER_TOOLS = [
  {
    name: 'poser_question',
    description:
      "Pose une question à ton chef ou à la personne qui pilote le projet. Polyagent la garde jusqu'à la réponse et la remet dès que le destinataire est libre ; la réponse arrive dans ton terminal. Une phrase, 1500 caractères au plus ; le détail va dans un fichier du dépôt dont tu donnes le chemin. Après l'appel, termine ton tour et attends.",
    inputSchema: {
      type: 'object',
      properties: {
        texte: { type: 'string', description: 'La question, en une phrase complète.' },
        defaut: {
          type: 'string',
          description:
            "Facultatif : la réponse que tu donnerais, un des choix de ta question. La personne la valide d'un clic, seule ou avec d'autres ; elle répond toujours elle-même. Jamais pour une fusion, un push, une dépense, des données personnelles ou une suppression.",
        },
        raison: {
          type: 'string',
          description: 'Facultatif, avec defaut : pourquoi, en une phrase.',
        },
      },
      required: ['texte'],
    },
  },
  {
    name: 'rendre_compte_chef',
    description:
      "Rends compte à ton chef quand tu as fini ou que tu as un verdict. Sans cet appel il ne sait pas que tu as fini. Polyagent le garde et le tape dans son terminal dès qu'il est libre. Une phrase complète (résultat ou verdict, branche), 1500 caractères au plus ; le détail va dans un fichier du dépôt dont tu donnes le chemin.",
    inputSchema: {
      type: 'object',
      properties: {
        texte: { type: 'string', description: 'Le compte rendu, en une phrase complète.' },
      },
      required: ['texte'],
    },
  },
];

/** The project's memory (ADR-0068), for every agent of a project, chef or member. */
const MEMORY_TOOLS = [
  {
    name: 'noter',
    description:
      "Ajoute une note à la mémoire du projet, lue par toute IA qui reprendra le travail (une autre IA, ou toi après un vidage de contexte). type agent : ton carnet (fait, en cours, reste) ; decision : une décision prise, avec un titre ; piege : un piège évité, avec un titre ; projet : ce qui vaut pour tout le projet. Courte et datée, 4000 caractères au plus, jamais de secret. Rien n'est effacé : une note corrigée s'ajoute après.",
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['agent', 'decision', 'piege', 'projet'] },
        titre: {
          type: 'string',
          description: 'Pour decision et piege : le sujet, en quelques mots.',
        },
        texte: { type: 'string', description: 'La note, en Markdown.' },
      },
      required: ['type', 'texte'],
    },
  },
  {
    name: 'memoire',
    description:
      'Lit la mémoire du projet. Sans fichier : la liste des notes (projet.md, carnets des agents, décisions, pièges). Avec un fichier (ex. projet.md, agents/dev-front.md, decisions/numero-de-piece) : son contenu. À lire au début de chaque tâche.',
    inputSchema: {
      type: 'object',
      properties: { fichier: { type: 'string', description: 'Facultatif : la note à lire.' } },
    },
  },
];

const memoryHandlers = {
  async noter({ type, titre, texte }) {
    const { file } = await api(`/agents/${SELF}/memoire`, {
      method: 'POST',
      body: JSON.stringify({ type, titre, texte }),
    });
    return `Noté dans la mémoire du projet : ${file}.`;
  },
  async memoire({ fichier }) {
    const query = fichier ? `?fichier=${encodeURIComponent(String(fichier))}` : '';
    const { text } = await api(`/agents/${SELF}/memoire${query}`);
    return text;
  },
};
MEMBER_TOOLS.push(...MEMORY_TOOLS);

/** A business team records its decisions where the person reads them (ADR-0080). */
const DECISION_TOOL = {
  name: 'enregistrer_decision',
  description:
    "Enregistre une décision métier de ton équipe (une règle ou un choix que les développeurs devront suivre) dans docs/metier/decisions.md, sur ta branche : Polyagent prend le numéro. Le directeur la présente à la personne, qui la valide ou la refuse ; validée, elle s'affiche dans l'onglet Métier. Une décision par appel ; commite le fichier avec ton travail.",
  inputSchema: {
    type: 'object',
    properties: {
      titre: { type: 'string', description: 'La décision, en une phrase.' },
      source: {
        type: 'string',
        description:
          "D'où elle vient : texte de loi, document du client, « décision de la personne ». Sans source, ne mets rien : jamais une source inventée.",
      },
      detail: { type: 'string', description: 'Facultatif : exceptions, raison, où lire la suite.' },
    },
    required: ['titre'],
  },
};
if (process.env.POLYAGENT_METIER === 'ecrit') {
  MEMBER_TOOLS.push(DECISION_TOOL);
  TOOLS.push(DECISION_TOOL);
}

/** The person's answer to a business decision, told by the directeur or the chef de projet (ADR-0081). */
const DECIDE_TOOL = {
  name: 'trancher_decision',
  description:
    "Enregistre la réponse de la personne à une règle métier (D-012…) : valider ou refuser. Seulement après sa réponse explicite à cette règle, jamais de toi-même. Un refus demande sa raison : l'équipe s'en sert pour s'améliorer.",
  inputSchema: {
    type: 'object',
    properties: {
      decision: { type: 'string', description: 'Le numéro de la décision, par exemple D-012.' },
      reponse: { type: 'string', enum: ['valider', 'refuser'] },
      raison: { type: 'string', description: 'Pour un refus : pourquoi, avec ses mots.' },
    },
    required: ['decision', 'reponse'],
  },
};
TOOLS.push(DECIDE_TOOL);
DIRECTION_TOOLS.push({
  ...DECIDE_TOOL,
  inputSchema: {
    ...DECIDE_TOOL.inputSchema,
    properties: { projet: PROJECT_PARAM, ...DECIDE_TOOL.inputSchema.properties },
    required: ['projet', ...DECIDE_TOOL.inputSchema.required],
  },
});

/** A chef gives a task to the AI that does it best, or relieves one out of quota (ADR-0068). */
TOOLS.push({
  name: 'changer_ia',
  description:
    "Remplace l'IA d'un agent que tu diriges (ou la tienne) par une autre : claude (Claude Code), codex (Codex) ou opencode (OpenCode, presque tous les modèles). Même tâche, même branche, mêmes fichiers : rien n'est perdu ; l'agent écrit sa passation s'il répond, Polyagent ajoute ce qu'il sait. Pour confier un type de travail à l'IA qui le fait le mieux. Une limite d'IA atteinte est déjà traitée seule.",
  inputSchema: {
    type: 'object',
    properties: {
      agent: { type: 'string', description: "Nom ou identifiant de l'agent." },
      ia: { type: 'string', enum: ['claude', 'codex', 'opencode'] },
      raison: { type: 'string', description: 'Pourquoi, en quelques mots.' },
    },
    required: ['agent', 'ia'],
  },
});

/** A chef asks the person a question through the directeur: kept on disk, with a reminder. */
TOOLS.push({
  name: 'poser_question',
  description:
    "Chef de projet : pose une question à la personne qui pilote, par le directeur de l'onglet Direction. Polyagent la garde jusqu'à la réponse, la remet au directeur dès qu'il est libre et le relance si personne ne répond ; la réponse arrive dans ton terminal. À utiliser pour toute question à la personne (adresse, choix, validation), plutôt que de l'écrire seulement dans ton terminal. Une phrase, 1500 caractères au plus. Après l'appel, termine ton tour et attends.",
  inputSchema: MEMBER_TOOLS[0].inputSchema,
});
TOOLS.push(...MEMORY_TOOLS);

/** The guide's tools: Polyagent's documentation and its state now, read only. */
const GUIDE_TOOLS = [
  {
    name: 'sommaire_doc',
    description:
      'Les pages de la documentation de Polyagent : README, CHANGELOG, runbook (pannes), spécification, guide pour tester, décisions d’architecture (ADR), fiches de rôle des agents.',
  },
  {
    name: 'chercher_doc',
    description:
      'Les lignes de la documentation de Polyagent qui contiennent tous les mots donnés (sans tenir compte des accents), avec leur page et leur section.',
    inputSchema: {
      type: 'object',
      properties: {
        mots: {
          type: 'string',
          description: 'Deux ou trois mots, par exemple « limite terminaux ».',
        },
      },
      required: ['mots'],
    },
  },
  {
    name: 'lire_doc',
    description: 'Une page entière de la documentation, par son chemin (voir sommaire_doc).',
    inputSchema: {
      type: 'object',
      properties: { chemin: { type: 'string', description: 'Par exemple docs/runbook.md.' } },
      required: ['chemin'],
    },
  },
  {
    name: 'etat',
    description:
      "L'état de Polyagent maintenant : onglets ouverts et celui devant, agents de chaque onglet (rôle, état, question en attente, build), terminaux ouverts et leur limite, jetons GitHub et OpenLegi enregistrés ou non.",
  },
  {
    name: 'point_projet',
    description:
      "Le détail d'un onglet (un projet ou la Direction) : son plan et chacun de ses agents (rôle, tâche, état, build, branche).",
    inputSchema: {
      type: 'object',
      properties: { projet: PROJECT_PARAM },
      required: ['projet'],
    },
  },
];

async function api(path, init, project = PROJECT) {
  const res = await fetch(`${API}/api${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(project ? { 'x-polyagent-projet': project } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `Erreur ${res.status}`);
  return body;
}

function state(agent) {
  const { activity, merge, ask } = agent;
  if (ask) {
    const minutes = Math.max(0, Math.round((Date.now() - ask.since) / 60_000));
    return `question posée il y a ${minutes} min, ${ask.delivered ? 'remise, sans réponse' : 'pas encore remise'} : « ${ask.text} »`;
  }
  if (activity.state === 'waiting') {
    return `attend une réponse${activity.question ? ` : « ${activity.question} »` : ''}`;
  }
  if (merge.conflicts.length > 0) return `conflit dans ${merge.conflicts.join(', ')}`;
  if (agent.startError) return 'IA arrêtée (la personne la relance depuis Polyagent)';
  if (agent.sleep === 'veille')
    return 'en veille (terminal libéré, réveillé par ton prochain message)';
  if (agent.sleep === 'attente') return 'attend un terminal libre';
  if (activity.state === 'working') return 'travaille';
  return `au repos${activity.last ? ` (dernier message : « ${activity.last} »)` : ''}`;
}

function buildText(build) {
  if (build.status === 'building' || build.stale) return 'build en cours';
  if (build.status === 'failed') return `build en échec (${build.errors.length} erreur(s))`;
  if (build.status === 'success') return 'build réussi';
  return 'pas encore construit';
}

/** « 45 min », « 2 h 05 » */
function durationText(ms) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** The time report of a project (ADR-0045), in a few lines. */
function timeText(project, report) {
  const lines = [`${project.name} (projet ${project.id})`];
  const days = report.days.slice(-7);
  if (days.length === 0) lines.push('Pas encore de temps relevé.');
  for (const d of days) {
    const median =
      d.medianReadyToMergeMs === undefined
        ? ''
        : `, délai médian avant fusion ${durationText(d.medianReadyToMergeMs)}`;
    lines.push(
      `- ${d.day} : ${Math.round(d.waitShare * 100)} % du temps à attendre la personne (${durationText(d.waitPersonMs)} sur ${durationText(d.activeMs)}), ${d.merged} tâche(s) fusionnée(s)${median}`,
    );
  }
  for (const w of report.waits) {
    const what = w.state === 'prete' ? 'branche prête, fusion à valider' : 'attend une réponse';
    lines.push(
      `- En attente : ${w.name ?? w.agentId}, ${what} depuis ${durationText(Date.now() - w.since)}`,
    );
  }
  return lines.join('\n');
}

/** « 20 min (médiane de 5 tâches, même rôle et même difficulté) » */
function estimateText({ ms, samples, basis }) {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const said =
    minutes < 60
      ? `${minutes} min`
      : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
  const same = {
    'rôle et difficulté': 'même rôle et même difficulté',
    difficulté: 'même difficulté',
    rôle: 'même rôle',
  }[basis];
  return `${said} (médiane de ${samples} tâches, ${same})`;
}

/** Time at work on the task so far, and how long this kind of task took before. */
function timingText(agent) {
  const parts = [];
  if (agent.workedMs) {
    const minutes = Math.max(1, Math.round(agent.workedMs / 60_000));
    parts.push(`au travail depuis ${minutes} min`);
  }
  if (agent.estimate) parts.push(`durée estimée ${estimateText(agent.estimate)}`);
  return parts.join(' · ');
}

function describeAgent(agent) {
  const parts = [
    state(agent),
    buildText(agent.build),
    `${agent.changedFiles.length} fichier(s) modifié(s) non commité(s)`,
    `${agent.commitsAhead} commit(s) prêt(s) à fusionner`,
    `branche ${agent.branch}`,
  ];
  if (agent.step) parts.push(`étape ${agent.step}`);
  const timing = timingText(agent);
  if (timing) parts.push(timing);
  if (agent.attention) {
    parts.push(
      agent.attention.kind === 'person'
        ? `à valider par la personne : ${agent.attention.reason}`
        : `avance seule : ${agent.attention.reason}`,
    );
  }
  const who = `${agent.name}${agent.role ? `, ${agent.role.name}` : ''}${agent.id === SELF ? ', toi' : ''}`;
  return `- ${agent.id} (${who}) : ${parts.join(' · ')}${agent.task ? `\n  tâche : ${agent.task}` : ''}`;
}

/** This agent, as the IDE lists it, with every agent. */
async function whoAmI() {
  const agents = await api('/agents');
  return { agents, me: agents.find((a) => a.id === SELF) };
}

/** The agents a chef d'équipe deals with: its team, itself, the chef de projet. */
function inReach(me, agent) {
  if (me?.role?.leads !== 'team') return true;
  return (
    agent.id === me.id ||
    agent.id === me.parent ||
    agent.role?.leads === 'project' ||
    (agent.role?.team?.id === me.role.team?.id && agent.role?.leads !== 'team')
  );
}

/** The published plan, each step with the agents working on it. */
function planText(plan, agents) {
  const lines = [`Plan : ${plan.objective}`];
  for (const step of plan.steps) {
    const here = agents.filter((a) => a.step === step.id);
    const names = here.map((a) => a.name);
    const waits = here.some((a) => a.attention?.kind === 'person')
      ? ' · à valider par la personne'
      : here.some((a) => a.attention?.kind === 'alone')
        ? ' · avance seule'
        : '';
    const after = step.dependsOn.length > 0 ? `, après ${step.dependsOn.join(', ')}` : '';
    lines.push(
      `- ${step.id} : ${step.title}${step.team ? ` (${step.team}${after})` : after ? ` (${after.slice(2)})` : ''} · ${names.length > 0 ? names.join(', ') : 'aucun agent'}${waits}`,
    );
  }
  return lines.join('\n');
}

function roleLine(role) {
  return `${role.id} : ${role.name}. ${role.description} (${role.ai ?? 'IA au choix'}${role.model ? `, ${role.model}` : ''})`;
}

/**
 * An open project other than the Direction tab, by its id or its name (`direction`: the
 * Direction tab too, where the directeur answers its colleagues' requests).
 */
async function findProject(wanted, { direction = false } = {}) {
  const projects = (await api('/projects', undefined, '')).filter((p) => direction || !p.direction);
  const key = String(wanted ?? '')
    .trim()
    .toLowerCase();
  const project =
    projects.find((p) => p.id.toLowerCase() === key) ??
    projects.find((p) => p.name.toLowerCase() === key);
  if (!project) {
    const names = projects.map((p) => `${p.id} (${p.name})`).join(', ') || 'aucun';
    throw new Error(`Projet introuvable : ${wanted}. Projets ouverts : ${names}.`);
  }
  return project;
}

function findAgent(agents, wanted) {
  const key = String(wanted ?? '').toLowerCase();
  const agent =
    agents.find((a) => a.id === key) ?? agents.find((a) => a.name.toLowerCase() === key);
  if (!agent) throw new Error(`Agent introuvable : ${wanted}. Voir l’outil point_projet.`);
  return agent;
}

/** The preparation of a project, as the directeur reads it. */
function setupText(project, setup, changed) {
  const name = (id) => setup.teams.find((t) => t.id === id)?.name ?? id;
  const lines = [
    `${project.name} (projet ${project.id}) : ${changed ? 'réglé. ' : ''}${setup.toPrepare ? 'à préparer' : 'préparé'}.`,
    `Équipes ${setup.teamsChosen ? 'choisies' : 'par défaut (pas encore choisies)'} : ${setup.selected.map(name).join(', ') || 'aucune'}.`,
  ];
  if (setup.proposed) {
    lines.push(
      `Équipes de ${setup.proposed.project}, à proposer : ${setup.proposed.teams.map(name).join(', ')}.`,
    );
  }
  lines.push('Équipes disponibles :');
  for (const t of setup.teams) {
    lines.push(`- ${t.id} : ${t.name}${t.optional ? ' (facultative)' : ''}. ${t.description}`);
  }
  lines.push(
    setup.jira.project
      ? `Jira : suit le projet ${setup.jira.project}.`
      : setup.jira.access
        ? 'Jira : aucun projet suivi (voir jira_projets).'
        : 'Jira : pas d’accès enregistré ; la personne le règle dans Réglages > Jira.',
  );
  return lines.join('\n');
}

/**
 * A write to Jira (ADR-0057): Polyagent keeps it for the person's « oui », or writes it at once
 * when she turned on automatic writes for that project. Never a deletion.
 */
async function jiraWrite(write, projet) {
  const target = projet ? (await findProject(projet)).id : undefined;
  const result = await api('/jira/ecritures', {
    method: 'POST',
    body: JSON.stringify({ agent: SELF, write, ...(target ? { projet: target } : {}) }),
  });
  if (result.done) return `Écrit dans Jira : ${result.done}.`;
  return `En attente de la personne : ${result.waiting.summary}. Elle répond dans Polyagent (bouton « Jira à valider ») ; sa réponse arrivera dans ton terminal. Dis-lui en une phrase ce que tu proposes et pourquoi.`;
}

/** The Jira project whose key or name looks like this name, if one does. */
function closestJira(projects, name) {
  const plain = (s) =>
    String(s)
      .normalize('NFD')
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase();
  const wanted = plain(name);
  if (!wanted) return undefined;
  return (
    projects.find((p) => plain(p.name) === wanted || plain(p.key) === wanted) ??
    projects.find((p) => plain(p.name).includes(wanted) || wanted.includes(plain(p.name)))
  );
}

const COLUMN_NAMES = {
  backlog: 'Backlog',
  todo: 'À faire',
  doing: 'En cours',
  tests: 'Tests',
  relecture: 'Relecture',
  validation: 'À valider',
  done: 'Terminé',
};

/** Why a card is stuck, from its agents: a question, a red build, a conflict, an AI stopped. */
function blockedBy(card, agents) {
  const reasons = [];
  for (const id of card.agents) {
    const a = agents.find((x) => x.id === id);
    if (!a) continue;
    if (a.ask || a.activity.state === 'waiting') reasons.push(`${a.name} attend une réponse`);
    else if (a.build?.status === 'failed') reasons.push(`build rouge chez ${a.name}`);
    else if (a.merge?.conflicts?.length) reasons.push(`conflit chez ${a.name}`);
    else if (a.startError) reasons.push(`IA de ${a.name} arrêtée`);
  }
  return reasons;
}

/** « 4/12 » for `2026-12-04`. */
function dayText(day) {
  const [, m, d] = String(day).split('-');
  return `${Number(d)}/${Number(m)}`;
}

/** The sprint of a project in one line (ADR-0058): goal, cards done, end, cards stuck. */
function sprintLine(board, agents) {
  const sprint = board.sprints.find((s) => !s.closedAt);
  if (!sprint) {
    const open = board.cards.filter((c) => c.column !== 'done').length;
    return open ? `pas de sprint en cours, ${open} carte(s) à faire` : 'tableau vide';
  }
  const cards = board.cards.filter((c) => c.sprint === sprint.id);
  const done = cards.filter((c) => c.column === 'done').length;
  const stuck = cards.filter((c) => c.column !== 'done' && blockedBy(c, agents).length).length;
  return (
    `sprint : « ${sprint.goal} », ${done}/${cards.length} cartes terminées` +
    `${sprint.ends ? `, fin le ${dayText(sprint.ends)}` : ''}${stuck ? `, ${stuck} bloquée(s)` : ''}` +
    `${sprint.reviewAskedAt ? ', revue demandée' : ''}`
  );
}

const directionHandlers = {
  ...studyHandlers,
  async idees() {
    const board = await api('/idees', undefined, '');
    if (board.notes.length === 0 && board.ideas.length === 0) {
      return 'Le tableau blanc des idées est vide.';
    }
    const note = (n) => `  - ${n.text.replace(/\s+/g, ' ')}${n.author ? ' (de toi)' : ''}`;
    const lines = [];
    for (const idea of board.ideas) {
      const own = board.notes.filter((n) => n.idea === idea.id);
      lines.push(`Idée « ${idea.title} » (${idea.id}, ${own.length} post-it(s))`, ...own.map(note));
    }
    const loose = board.notes.filter((n) => !n.idea);
    if (loose.length)
      lines.push(`Post-its pas encore rangés (${loose.length})`, ...loose.map(note));
    return lines.join('\n');
  },

  async ajouter_note({ texte, idee }) {
    const added = await api(
      '/idees/notes',
      {
        method: 'POST',
        body: JSON.stringify({ text: texte, idea: idee || undefined, author: 'directeur' }),
      },
      '',
    );
    const board = await api('/idees', undefined, '');
    const idea = board.ideas.find((i) => i.id === added.idea);
    return `Post-it posé sur le tableau blanc${idea ? `, dans l’idée « ${idea.title} »` : ''}.`;
  },

  async sprint({ projet }) {
    const project = await findProject(projet);
    const [board, agents] = await Promise.all([
      api('/tableau', undefined, project.id),
      api('/agents', undefined, project.id),
    ]);
    const sprint = board.sprints.find((s) => !s.closedAt);
    const cards = sprint ? board.cards.filter((c) => c.sprint === sprint.id) : board.cards;
    const lines = [`${project.name} (projet ${project.id}) : ${sprintLine(board, agents)}`];
    if (sprint?.ends) {
      const left = Math.ceil((Date.parse(`${sprint.ends}T23:59:59`) - Date.now()) / 86_400_000);
      lines.push(
        left >= 0 ? `${left} jour(s) restant(s).` : `Date de fin dépassée de ${-left} jour(s).`,
      );
    }
    for (const [column, name] of Object.entries(COLUMN_NAMES)) {
      const here = cards.filter((c) => c.column === column);
      if (here.length === 0) continue;
      lines.push(`${name} (${here.length})`);
      for (const c of here) {
        const who = c.agents
          .map((id) => agents.find((a) => a.id === id))
          .filter(Boolean)
          .map((a) => `${a.name} (${state(a)})`);
        const stuck = c.column === 'done' ? [] : blockedBy(c, agents);
        const checked = c.criteria.filter((k) => k.checked).length;
        lines.push(
          `- ${c.id} : ${c.title}${c.criteria.length ? ` · critères ${checked}/${c.criteria.length}` : ''}` +
            `${c.returns ? ` · ${c.returns} retour(s)` : ''}${who.length ? ` · ${who.join(', ')}` : ''}` +
            `${stuck.length ? ` · BLOQUÉE : ${stuck.join(', ')}` : ''}`,
        );
      }
    }
    return lines.join('\n');
  },

  async clore_sprint({ projet }) {
    const project = await findProject(projet);
    const board = await api('/tableau', undefined, project.id);
    const sprint = board.sprints.find((s) => !s.closedAt);
    if (!sprint) throw new Error(`${project.name} n’a pas de sprint en cours.`);
    await api(`/tableau/sprints/${sprint.id}/clore`, { method: 'POST' }, project.id);
    const left = board.cards.filter((c) => c.sprint === sprint.id && c.column !== 'done').length;
    return `Sprint « ${sprint.goal} » clos sur ${project.name}.${left ? ` ${left} carte(s) non terminée(s) restent dans leur colonne, hors sprint.` : ''}`;
  },

  async projets() {
    const projects = (await api('/projects', undefined, '')).filter((p) => !p.direction);
    if (projects.length === 0) return 'Aucun projet ouvert à part la Direction.';
    const blocks = await Promise.all(
      projects.map(async (p) => {
        const [agents, info, board] = await Promise.all([
          api('/agents', undefined, p.id),
          api('/project', undefined, p.id),
          api('/tableau', undefined, p.id).catch(() => undefined),
        ]);
        const chef = agents.find((a) => a.role?.leads === 'project');
        const waiting = agents.filter((a) => a.activity.state === 'waiting');
        const lines = [
          `${p.name} (projet ${p.id}) : ${info.status === 'ready' ? 'prêt' : info.status === 'error' ? 'en erreur' : 'en préparation'}, ${agents.length} agent(s)`,
        ];
        if (info.plan) {
          lines.push(`  plan : ${info.plan.objective} (${info.plan.steps.length} étapes)`);
        }
        if (board) lines.push(`  ${sprintLine(board, agents)}`);
        if (p.port) lines.push(`  port de son serveur de développement : ${p.port}`);
        if (p.portConflict) {
          const c = p.portConflict;
          lines.push(`  à corriger : ${c.file} dit le port ${c.port}, déjà pris par ${c.reason}`);
        }
        if (p.stalledSince) {
          const minutes = Math.max(1, Math.round((Date.now() - p.stalledSince) / 60_000));
          lines.push(`  à l’arrêt : personne n’y travaille depuis ${minutes} min`);
        }
        lines.push(
          chef ? `  chef de projet : ${chef.name}, ${state(chef)}` : '  pas de chef de projet',
        );
        for (const a of waiting) lines.push(`  attend : ${a.name} (${a.id})`);
        return lines.join('\n');
      }),
    );
    return blocks.join('\n');
  },

  async preparer_projet({ projet, equipes, jira, fini }) {
    const project = await findProject(projet);
    const body = {};
    if (equipes !== undefined) {
      if (!Array.isArray(equipes)) throw new Error('equipes : une liste d’identifiants.');
      body.teams = equipes.map(String);
    }
    if (jira !== undefined)
      body.jira = /^\s*(aucun|non|none)?\s*$/i.test(String(jira)) ? null : String(jira);
    if (fini === true) body.done = true;
    const changed = Object.keys(body).length > 0;
    const setup = await api(
      '/project/preparer',
      changed ? { method: 'PUT', body: JSON.stringify(body) } : undefined,
      project.id,
    );
    return setupText(project, setup, changed);
  },

  async jira_projets({ projet }) {
    const projects = await api('/jira/projets', undefined, '');
    if (projects.length === 0)
      return 'Aucun projet sur le site Jira (ou aucun visible avec ce jeton).';
    const near = projet ? closestJira(projects, (await findProject(projet)).name) : undefined;
    return projects
      .map(
        (p) =>
          `${p.key} : ${p.name}${p.type ? ` (${p.type})` : ''}${p === near ? ' ← proche du nom du projet, à proposer' : ''}`,
      )
      .join('\n');
  },

  async jira_creer_projet({ cle, nom, modele, projet }) {
    return jiraWrite({ kind: 'projet', key: cle, name: nom, template: modele ?? 'scrum' }, projet);
  },

  async jira_ticket({
    projet_jira,
    cle,
    titre,
    description,
    criteres,
    priorite,
    etiquettes,
    projet,
  }) {
    return jiraWrite(
      {
        kind: 'ticket',
        project: projet_jira,
        key: cle,
        title: titre,
        description,
        criteria: criteres,
        priority: priorite,
        labels: etiquettes,
      },
      projet,
    );
  },

  async jira_sprint({ projet_jira, nom, objectif, debut, fin, tickets, projet }) {
    return jiraWrite(
      {
        kind: 'sprint',
        project: projet_jira,
        name: nom,
        goal: objectif,
        start: debut,
        end: fin,
        issues: tickets ?? [],
      },
      projet,
    );
  },

  async lire_adr({ projet, fichier }) {
    return readAdr((await findProject(projet)).id, fichier);
  },

  async proposer_decoupage({ projet, cartes, sprint }) {
    const project = await findProject(projet);
    const draft = await api('/direction/decoupage', {
      method: 'POST',
      body: JSON.stringify({ agent: SELF, projet: project.id, ...draftBody(cartes, sprint) }),
    });
    return draftText(draft, project.name);
  },

  async point_projet({ projet }) {
    const project = await findProject(projet);
    const [agents, info] = await Promise.all([
      api('/agents', undefined, project.id),
      api('/project', undefined, project.id),
    ]);
    const lines = [`${project.name} (projet ${project.id})`];
    if (info.autonomy && info.autonomyGoal) {
      const { goal, criteria } = info.autonomyGoal;
      const { cards } = await api('/tableau', undefined, project.id);
      lines.push(`Autonomie avec tes propres cartes. But : ${goal}. C’est fini quand :`);
      criteria.forEach((text, i) => {
        const own = cards.filter((c) => c.director?.criterion === text).map((c) => c.id);
        lines.push(
          `${i + 1}. ${text} (${own.length ? `cartes : ${own.join(', ')}` : 'aucune carte'})`,
        );
      });
    }
    if (info.plan) lines.push(planText(info.plan, agents));
    lines.push(agents.length === 0 ? 'Aucun agent.' : agents.map(describeAgent).join('\n'));
    return lines.join('\n');
  },

  async temps({ projet }) {
    const projects = projet
      ? [await findProject(projet)]
      : (await api('/projects', undefined, '')).filter((p) => !p.direction);
    if (projects.length === 0) return 'Aucun projet ouvert à part la Direction.';
    const blocks = [];
    for (const project of projects) {
      blocks.push(timeText(project, await api('/temps', undefined, project.id)));
    }
    return blocks.join('\n\n');
  },

  async message_chef({ projet, texte }) {
    if (!texte) throw new Error('Il faut un texte.');
    const project = await findProject(projet);
    const agents = await api('/agents', undefined, project.id);
    const chef = agents.find((a) => a.role?.leads === 'project');
    if (!chef) throw new Error(`${project.name} n’a pas de chef de projet.`);
    const text = /^\s*(oui|non|yes|no|o|n|y|ok)\s*$/i.test(String(texte))
      ? String(texte)
      : `${COMPETENCES ? '[Responsable des compétences]' : COSTS ? '[Directeur financier]' : '[Directeur]'} ${texte}`;
    await api(
      `/agents/${chef.id}/message`,
      { method: 'POST', body: JSON.stringify({ text }) },
      project.id,
    );
    return `Message écrit dans le terminal de ${chef.name}, chef de projet de ${project.name}.`;
  },

  async lancer_chef({ projet, consigne }) {
    const project = await findProject(projet);
    const chef = await api(
      '/direction/lancer-chef',
      { method: 'POST', body: JSON.stringify({ projet: project.id, consigne }) },
      '',
    );
    return `${chef.name} lancé dans ${project.name} : il commence par les premières ADR, puis le découpage et le premier sprint.`;
  },

  async reveiller_agent({ projet, agent }) {
    if (!agent) throw new Error('Il faut un agent.');
    const project = await findProject(projet);
    const target = findAgent(await api('/agents', undefined, project.id), agent);
    if (!target.sleep) return `${target.name} est déjà éveillé.`;
    await api(`/agents/${target.id}/reveil`, { method: 'POST' }, project.id);
    return `${target.name} (${project.name}) se réveille : son IA reprend sa conversation dans quelques secondes.`;
  },

  async fermer_agent({ projet, agent }) {
    if (!agent) throw new Error('Il faut un agent.');
    const project = await findProject(projet);
    const target = findAgent(await api('/agents', undefined, project.id), agent);
    await api(`/agents/${target.id}/fermer`, { method: 'POST', body: '{}' }, project.id);
    return `${target.name} (${project.name}) est fermé : son travail était fusionné.`;
  },

  async parler({ texte, attendre_reponse }) {
    if (!texte) throw new Error('Il faut un texte.');
    await api('/direction/parler', {
      method: 'POST',
      body: JSON.stringify({ agent: SELF, text: String(texte), reply: attendre_reponse === true }),
    });
    return attendre_reponse === true
      ? 'Dit à voix haute, le micro s’ouvre : la réponse de la personne arrivera dans ton terminal (si elle a coché « Annonces vocales » et « Écouter ma réponse »).'
      : 'Dit à voix haute (si la personne a coché « Annonces vocales »).';
  },

  async decider_seul({ projet, agent, reponse, raison, question }) {
    if (!agent || !reponse || !raison)
      throw new Error('Il faut un agent, une réponse et sa raison.');
    const project = await findProject(projet);
    const target = findAgent(await api('/agents', undefined, project.id), agent);
    const sent = await api(
      `/agents/${target.id}/decider`,
      { method: 'POST', body: JSON.stringify({ directeur: SELF, reponse, raison, question }) },
      project.id,
    );
    return (
      sent.held ?? `Décision transmise à ${target.name} (${project.name}) et notée au journal.`
    );
  },

  async creer_cartes_autonomie({ projet, cartes }) {
    if (!Array.isArray(cartes)) throw new Error('cartes : une liste.');
    const project = await findProject(projet);
    const { created, proposed } = await api(
      '/project/autonomie/cartes',
      {
        method: 'POST',
        body: JSON.stringify({
          directeur: SELF,
          cartes: cartes.map((c) => ({
            title: c.titre,
            description: c.description,
            criteria: c.criteres,
            end: c.critere_de_fin,
            team: c.equipe,
            difficulty: c.difficulte,
            priority: c.priorite,
          })),
        }),
      },
      project.id,
    );
    const lines = [];
    if (created.length > 0) {
      lines.push(
        `Cartes créées sur ${project.name} : demande à son chef de projet de les suivre (message_chef).`,
        ...created.map((c) => `- ${c.id} : ${c.title}`),
      );
    }
    if (proposed.length > 0) {
      lines.push(
        'Réservées à la personne, proposées en brouillon : dis-le-lui et avance sur le reste.',
        ...proposed.map((c) => `- ${c.title}`),
      );
    }
    return lines.join('\n');
  },

  async repondre_agent({ projet, agent, texte }) {
    if (!agent || !texte) throw new Error('Il faut un agent et un texte.');
    const project = await findProject(projet, { direction: true });
    const target = findAgent(await api('/agents', undefined, project.id), agent);
    // A choice number only answers a menu still on screen: it may have been answered already.
    if (/^\s*[1-9]\s*$/.test(String(texte)) && target.activity.state !== 'waiting') {
      throw new Error(`${target.name} n’attend plus de réponse : on lui a peut-être déjà répondu.`);
    }
    await api(
      `/agents/${target.id}/message`,
      { method: 'POST', body: JSON.stringify({ text: String(texte) }) },
      project.id,
    );
    return `Réponse transmise à ${target.name} (${project.name}).`;
  },
};

const STATUS = {
  proposee: 'proposée, attend la personne',
  active: 'en usage',
  retiree: 'retirée',
  refusee: 'refusée',
};

/** Keeps the parts of a unified diff about these paths. */
function diffOf(diff, paths) {
  return diff
    .split(/(?=^diff --git )/m)
    .filter((part) => {
      const file = /^diff --git a\/(\S+)/.exec(part)?.[1] ?? '';
      return paths.some((p) => file.startsWith(p));
    })
    .join('');
}

/** Millions, with one decimal: 1234567 → « 1,2 M ». */
function millions(n) {
  return `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`;
}

/** Thousands: 152340 → « 152 k ». */
function thousands(n) {
  return `${Math.round(n / 1000).toLocaleString('fr-FR')} k`;
}

const costsHandlers = {
  ...studyHandlers,
  projets: directionHandlers.projets,
  message_chef: directionHandlers.message_chef,
  rendre_compte: reportToDirector,

  async consommation({ projet }) {
    const costs = await api('/couts', undefined, '');
    const wanted = projet ? (await findProject(projet)).id : undefined;
    const lines = [
      `Aujourd'hui (${costs.day}) : ${millions(costs.today.weighted)} jetons pondérés` +
        (costs.budget
          ? ` sur un budget de ${costs.budget} M (${Math.round((costs.today.weighted / 1_000_000 / costs.budget) * 100)} %).`
          : ', sans budget fixé.'),
    ];
    for (const project of costs.projects) {
      if (wanted && project.id !== wanted) continue;
      lines.push(
        `${project.name} (projet ${project.id}) : ${millions(project.today.weighted)} aujourd'hui`,
      );
      const agents = [...project.agents].sort((a, b) => b.today.weighted - a.today.weighted);
      for (const a of agents) {
        const who = `${a.name} (${a.id}${a.role ? `, ${a.role}` : ''})`;
        if (!a.measured) {
          lines.push(`- ${who} : ${a.ai ?? 'sans IA'}, non mesuré`);
          continue;
        }
        lines.push(
          `- ${who} : ${a.model ?? 'modèle par défaut'} · aujourd'hui ${millions(a.today.weighted)} (${a.today.turns} réponses) · total ${millions(a.total.weighted)} · contexte ${thousands(a.context)}${a.resets ? ` · vidé ${a.resets} fois` : ''}`,
        );
      }
    }
    return lines.join('\n');
  },

  async changer_modeles({ modele, projet, equipe, role, agents }) {
    if (!modele) throw new Error('Il faut un modèle.');
    const project = projet ? (await findProject(projet)).id : undefined;
    const changes = await api('/couts/modeles', {
      method: 'POST',
      body: JSON.stringify({ model: modele, project, team: equipe, role, agents, agent: SELF }),
    });
    return [
      `${changes.length} agent(s) passé(s) sur ${modele} :`,
      ...changes.map(
        (c) => `- ${c.name} (${c.project}) : ${c.live ? 'tout de suite' : 'au prochain lancement'}`,
      ),
    ].join('\n');
  },

  async vider_contexte({ projet, agent, tache }) {
    const project = await findProject(projet);
    const target = findAgent(await api('/agents', undefined, project.id), agent);
    await api(
      `/agents/${target.id}/reset`,
      { method: 'POST', body: JSON.stringify(tache ? { task: tache } : {}) },
      project.id,
    );
    return `${target.name} écrit sa passation, puis son contexte sera vidé et sa ${tache ? 'nouvelle ' : ''}tâche redonnée.`;
  },
};

const competencesHandlers = {
  ...studyHandlers,
  projets: directionHandlers.projets,
  message_chef: directionHandlers.message_chef,
  rendre_compte: reportToDirector,

  async travail_coachs({ projet }) {
    const projects = projet
      ? [await findProject(projet)]
      : (await api('/projects', undefined, '')).filter((p) => !p.direction);
    if (projects.length === 0) return 'Aucun projet ouvert à part la Direction.';
    const blocks = [];
    for (const project of projects) {
      const agents = await api('/agents', undefined, project.id);
      const coachs = agents.filter((a) => a.role?.id === COACH_ROLE);
      if (coachs.length === 0) {
        blocks.push(`${project.name} (projet ${project.id}) : pas de coach de compétences.`);
        continue;
      }
      for (const coach of coachs) {
        const { diff } = await api(`/agents/${coach.id}/diff`, undefined, project.id);
        let changes = diffOf(diff, COACH_PATHS);
        if (changes.length > COACH_DIFF_LIMIT) {
          changes = `${changes.slice(0, COACH_DIFF_LIMIT)}\n[… coupé : demande au coach le détail]`;
        }
        blocks.push(
          [
            `${project.name} (projet ${project.id}) : ${coach.name} (${coach.id}), ${state(coach)}, branche ${coach.branch}`,
            coach.task ? `tâche : ${coach.task}` : '',
            changes ? changes : 'Rien de changé encore dans les fiches, skills ou notes.',
          ]
            .filter(Boolean)
            .join('\n'),
        );
      }
    }
    return blocks.join('\n\n');
  },

  async message_coach({ projet, agent, texte }) {
    if (!texte) throw new Error('Il faut un texte.');
    const project = await findProject(projet);
    const coachs = (await api('/agents', undefined, project.id)).filter(
      (a) => a.role?.id === COACH_ROLE,
    );
    if (coachs.length === 0) {
      throw new Error(`${project.name} n’a pas de coach de compétences : demande-le à son chef.`);
    }
    if (!agent && coachs.length > 1) {
      throw new Error(`Plusieurs coachs : ${coachs.map((c) => c.name).join(', ')}. Donne agent.`);
    }
    const coach = agent ? findAgent(coachs, agent) : coachs[0];
    await api(
      `/agents/${coach.id}/message`,
      {
        method: 'POST',
        body: JSON.stringify({ text: `[Responsable des compétences] ${texte}` }),
      },
      project.id,
    );
    return `Message écrit dans le terminal de ${coach.name} (${project.name}).`;
  },

  async fiches() {
    const { roles, waiting } = await api('/competences');
    const lines = [`${waiting} version(s) attendent la personne.`];
    for (const role of roles) {
      const stored = role.versions.filter((v) => v.version > 0);
      lines.push(
        `- ${role.role} (${role.name}) : version ${role.active} en usage${stored.length === 0 ? ', fiche d’origine' : ''}`,
      );
      for (const v of stored) {
        const bench = v.bench
          ? v.bench.verdict
            ? ` · banc d'essai : ${v.bench.verdict}`
            : ` · banc d'essai en cours (${v.bench.runs.length} tâche(s))`
          : v.status === 'proposee'
            ? " · banc d'essai pas lancé"
            : '';
        lines.push(
          `  v${v.version} ${STATUS[v.status] ?? v.status}${bench}, par ${v.author} : ${v.reason}`,
        );
      }
    }
    return lines.join('\n');
  },

  async lire_fiche({ role, version }) {
    if (!role) throw new Error('Il faut un rôle.');
    const n =
      version === undefined || version === null || version === ''
        ? (await api('/competences')).roles.find((r) => r.role === role)?.active
        : Number(version);
    if (n === undefined) throw new Error(`Rôle inconnu : ${role}. Voir l’outil fiches.`);
    const sheet = await api(`/competences/${encodeURIComponent(role)}/${n}`);
    return sheet.diff
      ? `${sheet.text}\n\nCe qu'elle change par rapport à la version en usage :\n${sheet.diff}`
      : `Version ${n} de ${role}, en usage :\n\n${sheet.text}`;
  },

  async taches_reference({ role, taches }) {
    if (!role) throw new Error('Il faut un rôle.');
    const path = `/competences/${encodeURIComponent(role)}/taches`;
    const tasks = taches
      ? await api(path, {
          method: 'PUT',
          body: JSON.stringify({
            agent: SELF,
            taches: taches.map((t) => ({ title: t.titre, task: t.tache, criteria: t.criteres })),
          }),
        })
      : await api(path);
    if (tasks.length === 0) return `Pas encore de tâche de référence pour ${role}.`;
    return tasks
      .map((t, i) => `${i + 1}. ${t.title}\n   tâche : ${t.task}\n   critères : ${t.criteria}`)
      .join('\n');
  },

  async lancer_banc({ role, version, projet }) {
    const project = await findProject(projet);
    const runs = await api(`/competences/${encodeURIComponent(role)}/${Number(version)}/banc`, {
      method: 'POST',
      body: JSON.stringify({ projet: project.id, agent: SELF }),
    });
    const lines = runs.map(
      (r) =>
        `- ${r.task} : A ${r.before} (version ${r.beforeVersion}), B ${r.after} (version ${version})`,
    );
    return `Banc d'essai lancé dans ${project.name} :\n${lines.join('\n')}\nQuand ils ont fini, compare avec resultat_banc puis noter_banc.`;
  },

  async resultat_banc({ role, version }) {
    const { entry } = await api(`/competences/${encodeURIComponent(role)}/${Number(version)}`);
    const runs = entry.bench?.runs ?? [];
    if (runs.length === 0)
      return `Pas de banc d'essai lancé pour la version ${version} de ${role}.`;
    const blocks = [];
    for (const run of runs) {
      const agents = await api('/agents', undefined, run.project);
      for (const [label, id] of [
        ['A', run.before],
        ['B', run.after],
      ]) {
        const agent = agents.find((a) => a.id === id);
        if (!agent) {
          blocks.push(`${run.task} · ${label} (${id}) : n'est plus dans ${run.projectName}.`);
          continue;
        }
        let { diff } = await api(`/agents/${id}/diff`, undefined, run.project);
        if (diff.length > COACH_DIFF_LIMIT) {
          diff = `${diff.slice(0, COACH_DIFF_LIMIT)}\n[… coupé]`;
        }
        blocks.push(
          `${run.task} · ${label} (${id}) : ${state(agent)} · ${buildText(agent.build)} · ${agent.commitsAhead} commit(s)\n${diff || 'Aucun changement.'}`,
        );
      }
    }
    if (entry.bench.verdict) blocks.unshift(`Verdict déjà donné : ${entry.bench.verdict}.`);
    return blocks.join('\n\n');
  },

  async noter_banc({ role, version, verdict, details }) {
    const entry = await api(`/competences/${encodeURIComponent(role)}/${Number(version)}/verdict`, {
      method: 'POST',
      body: JSON.stringify({ verdict, details, agent: SELF }),
    });
    return `Verdict « ${entry.bench.verdict} » noté pour la version ${version} de ${role}.${entry.bench.verdict === 'moins-bonne' ? ' Elle ne peut pas être appliquée.' : ' Dis à la personne qu’elle peut l’appliquer (Réglages > Compétences).'}`;
  },

  async proposer_fiche({ role, texte, raison }) {
    const version = await api('/competences/propositions', {
      method: 'POST',
      body: JSON.stringify({ role, text: texte, reason: raison, agent: SELF }),
    });
    return `Version ${version.version} de ${role} proposée. Lance son banc d'essai (taches_reference puis lancer_banc) : la personne ne l'applique qu'avec un verdict meilleure ou égale (Réglages > Compétences).`;
  },
};

const handlers = {
  async equipes() {
    const { roles, teams } = await api(
      SELF ? `/roles?agent=${encodeURIComponent(SELF)}` : '/roles',
    );
    const byId = new Map(roles.map((r) => [r.id, r]));
    const lines = [];
    const listed = new Set();
    if (teams.some((t) => t.lead && byId.has(t.lead))) {
      lines.push("Crée le chef de chaque équipe dont l'objectif a besoin : il crée ses agents.");
    }
    for (const team of teams) {
      lines.push(`${team.name} (${team.id}) : ${team.description}`);
      if (team.when) lines.push(`  quand : ${team.when}`);
      if (team.after?.length) lines.push(`  après : ${team.after.join(', ')}`);
      const chef = byId.get(team.lead);
      if (chef) {
        listed.add(chef.id);
        lines.push(`  chef : ${roleLine(chef)}`);
      }
      for (const id of team.roles) {
        const role = byId.get(id);
        if (!role) continue;
        listed.add(id);
        lines.push(`- ${roleLine(role)}`);
      }
    }
    if (teams.length === 0) lines.push('Aucune équipe choisie pour ce projet.');
    const others = roles.filter((r) => !listed.has(r.id) && !r.tools);
    if (others.length > 0) {
      lines.push('Autres rôles :');
      for (const role of others) lines.push(`- ${role.id} : ${role.name}. ${role.description}`);
    }
    return lines.join('\n');
  },

  async agents() {
    const [{ agents, me }, project] = await Promise.all([whoAmI(), api('/project')]);
    const shown = agents.filter((a) => inReach(me, a));
    const lines = project.plan ? [planText(project.plan, agents), ''] : [];
    lines.push(
      shown.length === 0 ? 'Aucun agent pour le moment.' : shown.map(describeAgent).join('\n'),
    );
    return lines.join('\n');
  },

  async demarrer_carte({ carte }) {
    if (!carte) throw new Error('Il faut la carte (voir tableau).');
    const id = encodeURIComponent(String(carte).trim());
    let card = await api(`/tableau/cartes/${id}`);
    if (card.column === 'done') throw new Error(`La carte ${card.id} est terminée.`);
    if (card.column === 'backlog') {
      card = await api(`/tableau/cartes/${id}/deplacer`, {
        method: 'POST',
        body: JSON.stringify({ colonne: 'todo' }),
      });
    }
    const criteria = card.criteria.map((k) => `- ${k.text}`).join('\n');
    return [
      `Carte ${card.id} prise : ${card.title}${card.team ? ` (équipe ${card.team})` : ''}.`,
      card.description ? `\n${card.description}` : '',
      criteria ? `\nCritères d'acceptation :\n${criteria}` : '',
      `\nPropose ton plan pour cette carte ; une fois validé, publie-le avec publier_plan (carte : ${card.id}) puis crée ses agents avec carte : ${card.id}. Elle passe En cours dès qu'un agent travaille, Tests quand le testeur s'y met, Relecture avec le relecteur ou la sécurité, À valider quand toutes ses branches sont prêtes ; un build rouge la renvoie En cours.`,
    ].join('');
  },

  async creer_agent({
    role,
    nom,
    tache,
    etape,
    carte,
    difficulte,
    justification,
    ia,
    modele,
    raison_modele,
  }) {
    if (!role || !nom || !tache) throw new Error('Il faut un rôle, un nom et une tâche.');
    const agent = await api('/agents', {
      method: 'POST',
      // The IDE checks that this chef may create this role.
      body: JSON.stringify({
        role,
        name: nom,
        task: tache,
        step: etape || undefined,
        card: carte || undefined,
        difficulty: difficulte || undefined,
        justification: justification || undefined,
        ia: ia || undefined,
        model: modele || undefined,
        modelReason: raison_modele || undefined,
        parent: SELF || undefined,
      }),
    });
    const niveau = agent.difficulty
      ? ` Difficulté ${agent.difficulty}${agent.model ? `, modèle ${agent.model}` : ''}.`
      : '';
    const duree = agent.estimate
      ? ` Durée estimée : ${estimateText(agent.estimate)}.`
      : ' Pas encore assez de tâches comparables pour estimer sa durée.';
    const attente =
      modele && agent.model !== modele
        ? ` ${modele} attend le « oui » de la personne : en attendant, l'agent travaille avec ${agent.model ?? 'le modèle de la grille'}.`
        : '';
    return `Agent créé : ${agent.id} (${agent.name}${agent.role ? `, ${agent.role.name}` : ''}) sur la branche ${agent.branch}.${niveau}${attente}${duree} Son IA démarre et reçoit sa tâche dès qu'elle est prête.`;
  },

  async tableau() {
    const board = await api('/tableau');
    const names = {
      backlog: 'Backlog',
      todo: 'À faire',
      doing: 'En cours',
      tests: 'Tests',
      relecture: 'Relecture',
      validation: 'À valider',
      done: 'Terminé',
    };
    const sprint = board.sprints.find((s) => !s.closedAt);
    const lines = sprint
      ? [`Sprint en cours : ${sprint.goal}${sprint.ends ? ` (fin le ${sprint.ends})` : ''}`]
      : [];
    for (const [column, name] of Object.entries(names)) {
      const cards = board.cards.filter((c) => c.column === column);
      lines.push(`${name} (${cards.length})`);
      for (const c of cards) {
        const criteria = c.criteria.map((k) => `[${k.checked ? 'x' : ' '}] ${k.text}`).join(' ; ');
        lines.push(
          `- ${c.id} : ${c.title}${c.priority !== 'normale' ? ` (priorité ${c.priority})` : ''}` +
            `${c.agents.length ? ` · agents : ${c.agents.join(', ')}` : ''}` +
            `${criteria ? ` · critères : ${criteria}` : ''}`,
        );
      }
    }
    return lines.join('\n');
  },

  async creer_carte({ titre, description, criteres, priorite, equipe, colonne }) {
    const card = await api('/tableau/cartes', {
      method: 'POST',
      body: JSON.stringify({
        agent: SELF || undefined,
        title: titre,
        description,
        criteria: criteres,
        priority: priorite,
        team: equipe,
        column: colonne,
      }),
    });
    return `Carte ${card.id} ajoutée : ${card.title} (${card.column === 'todo' ? 'À faire' : 'Backlog'}).`;
  },

  async lire_adr({ fichier }) {
    return readAdr(PROJECT, fichier);
  },

  async proposer_decoupage({ cartes, sprint }) {
    const draft = await api('/tableau/decoupage', {
      method: 'PUT',
      body: JSON.stringify({ agent: SELF || undefined, ...draftBody(cartes, sprint) }),
    });
    return draftText(draft, 'ce projet');
  },

  async proposer_criteres({ carte, criteres }) {
    if (!carte || !Array.isArray(criteres)) throw new Error('Il faut la carte et ses critères.');
    const card = await api(`/tableau/cartes/${encodeURIComponent(carte)}`, {
      method: 'PATCH',
      body: JSON.stringify({ agent: SELF || undefined, criteria: criteres }),
    });
    return `Critères de ${card.id} : ${card.criteria.map((k) => k.text).join(' ; ') || 'aucun'}.`;
  },

  async publier_plan({ objectif, etapes, carte }) {
    if (!objectif || !Array.isArray(etapes) || etapes.length === 0) {
      throw new Error('Il faut un objectif et au moins une étape.');
    }
    const plan = await api('/plan', {
      method: 'PUT',
      body: JSON.stringify({
        objective: objectif,
        agent: SELF || undefined,
        card: carte || undefined,
        steps: etapes.map((e) => ({
          id: e?.id,
          title: e?.titre,
          team: e?.equipe,
          dependsOn: e?.depend_de,
          files: e?.fichiers,
        })),
      }),
    });
    return [
      `Plan publié (${plan.steps.length} étapes) : il s'affiche dans le schéma de l'IDE.`,
      ...plan.steps.map((s) => `- ${s.id} : ${s.title}${s.team ? ` (${s.team})` : ''}`),
      "Donne à chaque agent que tu crées l'identifiant de son étape (paramètre etape de creer_agent).",
    ].join('\n');
  },

  async nouvelle_tache({ agent, tache, etape, carte }) {
    if (!agent || !tache) throw new Error('Il faut un agent et une tâche.');
    const { agents, me } = await whoAmI();
    const target = findAgent(agents, agent);
    if (target.id === SELF) throw new Error('Pour toi-même : vider_mon_contexte.');
    if (!inReach(me, target)) {
      throw new Error(`${target.name} n’est pas dans ton équipe : passe par le chef de projet.`);
    }
    await api(`/agents/${target.id}/reset`, {
      method: 'POST',
      body: JSON.stringify({
        task: String(tache),
        step: etape || undefined,
        card: carte || undefined,
        agent: SELF,
      }),
    });
    const who = target.role
      ? ` (${target.role.name}${target.role.team ? `, équipe ${target.role.team.name}` : ''})`
      : '';
    return `${target.name}${who} écrit sa passation ; son contexte sera vidé, puis il recevra la nouvelle tâche${etape ? ` de l'étape ${etape}` : ''}.`;
  },

  async vider_mon_contexte() {
    await api(`/agents/${SELF}/reset`, {
      method: 'POST',
      body: JSON.stringify({ written: true, agent: SELF }),
    });
    return 'Termine ton tour maintenant : Polyagent vide ta session, puis te redonne ta fiche, ta tâche et ta passation.';
  },

  async message_agent({ agent, texte }) {
    if (!agent || !texte) throw new Error('Il faut un agent et un texte.');
    const { agents, me } = await whoAmI();
    const wanted = String(agent).toLowerCase();
    const target =
      agents.find((a) => a.id === wanted) ?? agents.find((a) => a.name.toLowerCase() === wanted);
    if (!target) throw new Error(`Agent introuvable : ${agent}. Voir l’outil agents.`);
    if (target.id === SELF) throw new Error('Tu ne peux pas t’écrire à toi-même.');
    if (!inReach(me, target)) {
      throw new Error(`${target.name} n’est pas dans ton équipe : passe par le chef de projet.`);
    }
    // A choice number only answers a menu still on screen: it may have been answered already.
    if (/^\s*[1-9]\s*$/.test(String(texte)) && target.activity.state !== 'waiting') {
      throw new Error(`${target.name} n’attend plus de réponse : on lui a peut-être déjà répondu.`);
    }
    // Between chefs, say who writes; a bare « oui » or « non » still answers a question.
    let text = String(texte);
    if (me && target.role?.leads && !/^\s*(oui|non|yes|no|o|n|y|ok)\s*$/i.test(text)) {
      text = `[${me.role?.name ?? me.name}] ${text}`;
    }
    const sent = await api(`/agents/${target.id}/message`, {
      method: 'POST',
      body: JSON.stringify({ text, from: SELF }),
    });
    // Kept, not typed yet: the sender must not think the agent has read it.
    if (sent.held) return `Message gardé, pas encore lu : ${sent.held}`;
    return `Message écrit dans le terminal de ${target.name}.`;
  },

  async fermer_agent({ agent }) {
    if (!agent) throw new Error('Il faut un agent.');
    const { agents } = await whoAmI();
    const wanted = String(agent).toLowerCase();
    const target =
      agents.find((a) => a.id === wanted) ?? agents.find((a) => a.name.toLowerCase() === wanted);
    if (!target) throw new Error(`Agent introuvable : ${agent}. Voir l’outil agents.`);
    // The IDE checks that this chef may close this agent, and that its work is finished.
    await api(`/agents/${target.id}/fermer`, {
      method: 'POST',
      body: JSON.stringify({ by: SELF || undefined }),
    });
    return `${target.name} est fermé : son travail était fusionné.`;
  },

  rendre_compte: reportToDirector,
};

const memberHandlers = {
  async poser_question({ texte, defaut, raison }) {
    if (!texte) throw new Error('Il faut une question.');
    const asked = await api(`/agents/${SELF}/question`, {
      method: 'POST',
      body: JSON.stringify({
        text: String(texte),
        ...(defaut ? { defaut: String(defaut) } : {}),
        ...(raison ? { raison: String(raison) } : {}),
      }),
    });
    const proposal = asked.defaut
      ? ` Réponse proposée : « ${asked.defaut} ».`
      : asked.refusedDefault
        ? ` Réponse proposée retirée : ${asked.refusedDefault}.`
        : '';
    return `Question n° ${asked.id} enregistrée ${asked.delivered ? 'et remise' : 'et remise dès que son destinataire est libre'}.${proposal} La réponse arrivera ici, dans ton terminal : termine ton tour et attends-la ; si ton travail a une partie qui n'en dépend pas, avance-la d'abord.`;
  },
};

handlers.poser_question = memberHandlers.poser_question;
memberHandlers.enregistrer_decision = async ({ titre, source, detail }) => {
  const { id } = await api(`/agents/${SELF}/decision`, {
    method: 'POST',
    body: JSON.stringify({ titre, source, detail }),
  });
  return `Décision ${id} enregistrée dans docs/metier/decisions.md, à valider par la personne. Commite ce fichier avec ton travail.`;
};
handlers.enregistrer_decision = memberHandlers.enregistrer_decision;

async function decide({ decision, reponse, raison }, project, agent) {
  const id = String(decision ?? '')
    .trim()
    .toUpperCase();
  if (!/^D-\d{1,5}$/.test(id)) throw new Error('Il faut le numéro de la décision, comme D-012.');
  const { status } = await api(
    `/metier/decisions/${id}`,
    { method: 'POST', body: JSON.stringify({ action: reponse, note: raison, agent }) },
    project,
  );
  return `${id} ${status}.${status === 'validée' ? " Elle s'affiche dans l'onglet Métier." : ''}`;
}
handlers.trancher_decision = (args) => decide(args, undefined, SELF);
directionHandlers.trancher_decision = async (args) =>
  decide(args, (await findProject(args.projet)).id);
Object.assign(memberHandlers, memoryHandlers);
Object.assign(handlers, memoryHandlers);

handlers.changer_ia = async ({ agent, ia, raison }) => {
  if (!agent || !ia) throw new Error('Il faut un agent et une IA (claude, codex ou opencode).');
  const target = findAgent(await api('/agents'), agent);
  const info = await api(`/agents/${encodeURIComponent(target.id)}/ia`, {
    method: 'POST',
    body: JSON.stringify({ ia, raison, agent: SELF }),
  });
  return `L'IA de ${info.name} change (${ia}) : elle reprend sa tâche, sa branche et ses fichiers. Tu le verras dans sa frise.`;
};

memberHandlers.rendre_compte_chef = async ({ texte }) => {
  if (!texte) throw new Error('Il faut un texte.');
  const sent = await api(`/agents/${SELF}/rapport`, {
    method: 'POST',
    body: JSON.stringify({ text: String(texte) }),
  });
  return `Compte rendu ${sent.delivered ? 'remis à ton chef' : 'enregistré, remis à ton chef dès qu’il est libre'}.${sent.undecided ? ' Ton équipe n’a enregistré aucune décision : si ton travail en fixe une, enregistre-la avec enregistrer_decision.' : ''} Termine ton tour.`;
};

const guideHandlers = {
  async sommaire_doc() {
    const docs = await api('/guide/docs', undefined, '');
    return docs.map((d) => `- ${d.path} : ${d.title}`).join('\n');
  },

  async chercher_doc({ mots }) {
    const hits = await api(
      `/guide/recherche?q=${encodeURIComponent(String(mots ?? ''))}`,
      undefined,
      '',
    );
    if (hits.length === 0)
      return `Rien trouvé pour « ${mots} » : essaie d’autres mots, ou sommaire_doc.`;
    return hits.map((h) => `${h.path}:${h.line} (${h.section}) ${h.text}`).join('\n');
  },

  async lire_doc({ chemin }) {
    const { text } = await api(
      `/guide/doc?chemin=${encodeURIComponent(String(chemin ?? ''))}`,
      undefined,
      '',
    );
    return text;
  },

  async etat() {
    const [projects, settings] = await Promise.all([
      api('/projects', undefined, ''),
      api('/settings', undefined, ''),
    ]);
    const lines = [
      `Terminaux ouverts : ${settings.terminals.active} sur ${settings.terminals.max} au maximum (tous les onglets ensemble, réglable dans Réglages > Projet).`,
      `Jeton GitHub : ${settings.github.token ? `enregistré${settings.github.login ? ` (compte ${settings.github.login})` : ''}` : 'aucun'}. Jeton OpenLegi : ${settings.openlegi.token ? 'enregistré' : 'aucun'}.`,
    ];
    for (const p of projects) {
      const agents = await api('/agents', undefined, p.id);
      const where = p.direction ? 'onglet Direction' : `projet ${p.name} (${p.id})`;
      lines.push(
        `${where}${p.active ? ', devant' : ''} : ${p.status === 'ready' ? 'prêt' : p.status === 'error' ? 'en erreur' : 'en préparation'}, ${agents.length} agent(s)`,
      );
      for (const a of agents) {
        if (a.id === SELF) continue;
        lines.push(
          `  - ${a.name}${a.role ? ` (${a.role.name})` : ''} : ${state(a)} · ${buildText(a.build)}`,
        );
      }
    }
    return lines.join('\n');
  },

  async point_projet({ projet }) {
    const project = await findProject(projet, { direction: true });
    const [agents, info] = await Promise.all([
      api('/agents', undefined, project.id),
      api('/project', undefined, project.id),
    ]);
    const lines = [`${project.name} (onglet ${project.id})`];
    if (info.plan) lines.push(planText(info.plan, agents));
    lines.push(agents.length === 0 ? 'Aucun agent.' : agents.map(describeAgent).join('\n'));
    return lines.join('\n');
  },
};

/** A report to the directeur: from a chef de projet, or a colleague of the Direction tab. */
async function reportToDirector({ texte }) {
  if (!texte) throw new Error('Il faut un texte.');
  const { done } = await api('/direction/report', {
    method: 'POST',
    body: JSON.stringify({ agent: SELF, text: String(texte) }),
  });
  return done === 'told'
    ? 'Compte rendu écrit dans le terminal du directeur.'
    : 'Le directeur attend une réponse de la personne : il aura ton compte rendu dès qu’il sera libre.';
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handle(message) {
  const { id, method, params } = message;
  if (id === undefined) return; // notification
  try {
    if (method === 'initialize') {
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: params?.protocolVersion ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'polyagent', version: '0.1.0' },
        },
      });
    }
    if (method === 'ping') return send({ jsonrpc: '2.0', id, result: {} });
    if (method === 'tools/list') {
      return send({
        jsonrpc: '2.0',
        id,
        result: {
          // MCP wants a schema for every tool, even one without arguments.
          tools: (DIRECTION
            ? DIRECTION_TOOLS
            : COMPETENCES
              ? COMPETENCES_TOOLS
              : COSTS
                ? COSTS_TOOLS
                : GUIDE
                  ? GUIDE_TOOLS
                  : IDEAS
                    ? studyTools()
                    : MEMBER
                      ? MEMBER_TOOLS
                      : TOOLS
          ).map((tool) => ({ inputSchema: { type: 'object', properties: {} }, ...tool })),
        },
      });
    }
    if (method === 'tools/call') {
      const handler = (
        DIRECTION
          ? directionHandlers
          : COMPETENCES
            ? competencesHandlers
            : COSTS
              ? costsHandlers
              : GUIDE
                ? guideHandlers
                : IDEAS
                  ? studyHandlers
                  : MEMBER
                    ? memberHandlers
                    : handlers
      )[params?.name];
      if (!handler) {
        return send({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Outil inconnu : ${params?.name}` },
        });
      }
      try {
        const text = await handler(params.arguments ?? {});
        return send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text }] } });
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        return send({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text }], isError: true },
        });
      }
    }
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Méthode inconnue : ${method}` } });
  } catch (err) {
    send({ jsonrpc: '2.0', id, error: { code: -32603, message: String(err) } });
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON invalide' } });
  }
  void handle(message);
});
