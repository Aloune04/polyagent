import type { AgentInfo, GraphNode, VoiceIntent, VoiceResponse } from '@multi-ide/shared';
import { HttpError, type Orchestrator } from './agents.js';

const CONFIRM_MS = 60_000;

const NUMBERS: Record<string, number> = {
  un: 1,
  une: 1,
  premier: 1,
  premiere: 1,
  deux: 2,
  deuxieme: 2,
  second: 2,
  seconde: 2,
  trois: 3,
  troisieme: 3,
  quatre: 4,
  quatrieme: 4,
  cinq: 5,
  cinquieme: 5,
  six: 6,
  sixieme: 6,
  sept: 7,
  septieme: 7,
  huit: 8,
  huitieme: 8,
  neuf: 9,
  neuvieme: 9,
  dix: 10,
  dixieme: 10,
};

const AI_COMMANDS: Record<string, string> = {
  claude: 'claude',
  codex: 'codex',
  opencode: 'opencode',
  gemini: 'gemini',
  aider: 'aider',
};

const YES = /^(oui|ouais|yes|ok|okay|d accord|vas y|go|confirme|je confirme|c est bon|valide)\b/;
const NO = /^(non|no|annule|stop|laisse tomber|pas maintenant|surtout pas)\b/;

interface Pending {
  question: string;
  expiresAt: number;
  run: () => Promise<string>;
}

/**
 * Turns a French sentence (voice transcript or typed text) into an orchestrator action:
 * status, create/remove an agent, commit, revert, merge, push, rebuild, show a node.
 * Risky actions (merge, push, revert, removal) are reformulated and wait for a « oui ».
 */
/** Where what the person says goes before the fixed commands (ADR-0071). */
export interface VoiceDirector {
  /** Whether the person wants her words to go to the directeur. */
  on(): boolean;
  /** Sends them; false when there is no directeur to hear them. */
  send(text: string): Promise<boolean>;
}

/** « Commande : fusionne cadran » runs the fixed command, without the directeur. */
const COMMAND = /^\s*commande\s*[:,.]?\s*/i;

export class VoiceAssistant {
  private pending?: Pending;

  constructor(
    private readonly orchestrator: Orchestrator,
    private readonly director?: VoiceDirector,
  ) {}

  /** `original`: the sentence as it was said, for the directeur, when `spoken` is translated. */
  async handle(spoken: string, contextAgentId?: string, original = spoken): Promise<VoiceResponse> {
    const command = COMMAND.exec(spoken);
    const text = command ? spoken.slice(command[0].length) : spoken;
    const said = normalize(text);
    if (!said) return reply('unknown', 'Je n’ai rien entendu.', false);

    if (this.pending && this.pending.expiresAt < Date.now()) this.pending = undefined;
    const pending = this.pending;
    if (pending) {
      this.pending = undefined;
      if (YES.test(said)) {
        try {
          return reply('confirm', await pending.run(), true);
        } catch (err) {
          return reply('confirm', errorText(err), false);
        }
      }
      if (NO.test(said)) return reply('cancel', 'D’accord, j’annule.', true);
      // Anything else: a new command replaces the question.
    }
    // Everything else goes to the directeur, who understands free sentences (ADR-0071).
    if (!command && this.director?.on()) {
      try {
        if (await this.director.send(original)) {
          return { intent: 'director', reply: 'Transmis au directeur.', ok: true, silent: true };
        }
      } catch (err) {
        return reply('unknown', errorText(err), false);
      }
    }
    if (!pending && (YES.test(said) || /^non\b/.test(said))) {
      return reply('unknown', 'Il n’y a rien à confirmer pour le moment.', false);
    }

    try {
      // « Dis au chef de projet : … » first: the message may hold words of other commands.
      const message = this.findMessage(text);
      if (message) {
        await this.orchestrator.message(message.agent.id, message.text);
        return reply(
          'message',
          `C’est écrit dans le terminal de ${message.agent.name} : « ${message.text} ».`,
          true,
        );
      }
      return await this.dispatch(said, contextAgentId);
    } catch (err) {
      return reply('unknown', errorText(err), false);
    }
  }

  private async dispatch(said: string, contextAgentId?: string): Promise<VoiceResponse> {
    const o = this.orchestrator;
    if (/\b(aide|que peux tu|qu est ce que tu sais|quoi dire|commandes)\b/.test(said)) {
      return reply(
        'help',
        'Tu peux dire : où en est l’agent 2, crée un agent avec Claude pour ajouter une page, ' +
          'commite l’agent 1, fusionne l’agent 1, annule les modifications de l’agent 2, ' +
          'pousse sur GitHub, relance le build, montre-moi le nœud App, ouvre le fichier App, ' +
          'dis au chef de projet : ajoute une page contact, ' +
          'ou dis au chef design : montre-moi les maquettes, ' +
          'ou accepte les propositions.',
        true,
      );
    }

    // The answers the agents propose to their questions (ADR-0046): read, then confirmed.
    if (/\b(accepte|accepter|valide|valider|prends)\b.*\bpropositions?\b/.test(said)) {
      const asked = o.list().filter((a) => a.ask?.defaut);
      if (asked.length === 0) {
        return reply('accept', 'Aucune proposition n’attend ta réponse.', false);
      }
      const recap = asked.map((a) => `${a.name} : « ${a.ask!.defaut} »`).join(', ');
      const count = asked.length;
      return this.ask(
        'accept',
        `Je vais répondre à ${count} question${count > 1 ? 's' : ''} avec la proposition de l’agent. ${recap}. Tu confirmes ?`,
        async () => {
          const done: string[] = [];
          const missed: string[] = [];
          for (const a of asked) {
            try {
              await o.acceptDefault(a.id, a.ask!.id);
              done.push(a.name);
            } catch (err) {
              missed.push(`${a.name} (${errorText(err)})`);
            }
          }
          return [
            done.length > 0 ? `Réponse envoyée à ${done.join(', ')}.` : '',
            missed.length > 0 ? `Pas envoyée à ${missed.join(', ')}.` : '',
          ]
            .filter(Boolean)
            .join(' ');
        },
      );
    }

    if (/\b(cree|creer|ajoute|lance|demarre|nouvel|nouveau)\b.*\bagent\b/.test(said)) {
      return this.create(said);
    }

    // « Ouvre le fichier Commande » (ADR-0047): the file explorer, not the schema.
    if (/\bouvre\b.*\bfichier\b/.test(said)) return this.openFile(said);

    if (/\b(montre|affiche|centre|ouvre|va sur|zoome)\b/.test(said) && !/\bagent\b/.test(said)) {
      return this.focus(said, contextAgentId);
    }
    if (
      /\b(noeud|composant|fichier)\b/.test(said) &&
      /\b(montre|affiche|centre|ouvre)\b/.test(said)
    ) {
      return this.focus(said, contextAgentId);
    }

    if (/\b(pousse|push|publie|envoie sur (github|gitlab))\b/.test(said)) {
      const project = o.project;
      if (!project.remoteUrl) {
        return reply(
          'push',
          'Aucun dépôt distant n’est configuré : ajoute-le avec le bouton main.',
          false,
        );
      }
      return this.ask(
        'push',
        `Je vais pousser la branche ${project.baseBranch} vers ${host(project.remoteUrl)}. Tu confirmes ?`,
        async () => {
          await o.push();
          return `C’est poussé : ${project.baseBranch} est à jour sur ${host(project.remoteUrl!)}.`;
        },
      );
    }

    // « On en est », « on est l'agent… »: how speech recognition often hears « où en est ».
    if (
      /\b(ou en est|ou en sont|on en est|on en sont|statut|etat|ca avance|comment va|le point|resume)\b/.test(
        said,
      ) ||
      /\bon est (l )?l?agent\b/.test(said)
    ) {
      const agent = this.findAgent(said, undefined, false);
      if (agent) return reply('status', describe(agent, o.project.baseBranch), true);
      const agents = o.list();
      if (agents.length === 0) return reply('status', 'Il n’y a aucun agent pour le moment.', true);
      // One short phrase per agent: the overview is read aloud.
      const parts = agents.map(brief);
      return reply(
        'status',
        `${agents.length} agent${agents.length > 1 ? 's' : ''}. ${parts.join(' ')}`,
        true,
      );
    }

    if (/\b(fusionne|fusionner|merge|merger|integre)\b/.test(said)) {
      const agent = this.findAgent(said, contextAgentId);
      return this.ask(
        'merge',
        `Je vais fusionner la branche ${agent.branch} de ${agent.name} dans ${o.project.baseBranch}. Tu confirmes ?`,
        async () => {
          await o.merge(agent.id);
          return `${agent.name} est fusionné dans ${o.project.baseBranch}.`;
        },
      );
    }

    if (/\b(annule|revert|jette|abandonne|efface)\b/.test(said)) {
      const agent = this.findAgent(said, contextAgentId);
      const count = agent.changedFiles.length;
      if (count === 0) {
        return reply('discard', `${agent.name} n’a aucune modification à annuler.`, false);
      }
      return this.ask(
        'discard',
        `Je vais annuler les ${count} modification${count > 1 ? 's' : ''} non commitée${count > 1 ? 's' : ''} de ${agent.name}. Elles seront perdues. Tu confirmes ?`,
        async () => {
          await o.discard(agent.id);
          return `Les modifications de ${agent.name} sont annulées.`;
        },
      );
    }

    if (/\b(supprime|arrete|stoppe|ferme|tue)\b/.test(said)) {
      const agent = this.findAgent(said, contextAgentId);
      return this.ask(
        'remove',
        `Je vais arrêter et supprimer ${agent.name}, avec sa branche ${agent.branch}. Tu confirmes ?`,
        async () => {
          await o.remove(agent.id);
          return `${agent.name} est supprimé.`;
        },
      );
    }

    if (/\b(commit|commite|commiter|valide|enregistre)\b/.test(said)) {
      const agent = this.findAgent(said, contextAgentId);
      const done = await o.commit(agent.id);
      return reply(
        'commit',
        `C’est commité pour ${agent.name}. ${done.commitsAhead} commit${done.commitsAhead > 1 ? 's' : ''} prêt${done.commitsAhead > 1 ? 's' : ''} à fusionner.`,
        true,
      );
    }

    if (/\b(build|compile|recompile|reconstruis)\b/.test(said)) {
      const agent = this.findAgent(said, contextAgentId);
      const done = await o.rebuild(agent.id);
      return reply('build', `Build relancé pour ${agent.name} : ${buildText(done.build)}.`, true);
    }

    return reply(
      'unknown',
      'Je n’ai pas compris. Dis par exemple : « où en est l’agent 1 ? » ou « aide ».',
      false,
    );
  }

  private async create(said: string): Promise<VoiceResponse> {
    const ai = Object.keys(AI_COMMANDS).find((k) => new RegExp(`\\b${k}\\b`).test(said));
    const fake = /\b(factice|test|demo|faux)\b/.test(said);
    const name = said.match(/\b(?:nomme|appele|qui s appelle)\s+([a-z0-9]+)/)?.[1];
    const task = said.match(/\b(?:pour|qui doit|charge de)\s+(.+)$/)?.[1];
    // Answer right away: the first build and the start of the AI go on in the background.
    const agent = await this.orchestrator.create(
      {
        name: name ? capitalize(name) : undefined,
        task: task ?? '',
        command: ai ? AI_COMMANDS[ai] : undefined,
        fake: fake ? (/\berreur\b/.test(said) ? 'erreur' : 'composant') : undefined,
      },
      { wait: false },
    );
    const runs = ai ? ` avec ${capitalize(ai)}` : fake ? ' (agent factice)' : ' sans IA lancée';
    return reply(
      'create',
      `${agent.name} est créé${runs}, sur la branche ${agent.branch}.${task ? ` Tâche : ${task}.` : ''}`,
      true,
    );
  }

  private async focus(said: string, contextAgentId?: string): Promise<VoiceResponse> {
    const target = keywords(
      said.replace(
        /^.*?\b(montre moi|montre|affiche moi|affiche|centre sur|centre|ouvre|va sur|zoome sur)\b/,
        '',
      ),
    );
    if (!target) return reply('focus', 'Quel nœud veux-tu voir ?', false);

    const agents = this.orchestrator.list();
    if (agents.length === 0) return reply('focus', 'Il n’y a aucun agent pour le moment.', false);
    // The agent shown on screen first, then the others.
    agents.sort((a, b) => Number(b.id === contextAgentId) - Number(a.id === contextAgentId));
    let best: { agent: AgentInfo; node: GraphNode; score: number } | undefined;
    for (const agent of agents) {
      const { nodes } = await this.orchestrator.graph(agent.id);
      for (const node of nodes) {
        const score = matchScore(target, node);
        if (score > (best?.score ?? 0)) best = { agent, node, score };
      }
    }
    if (!best) return reply('focus', `Je ne trouve pas de nœud « ${target} ».`, false);
    return {
      intent: 'focus',
      reply: `Voici ${best.node.label}${agents.length > 1 ? ` chez ${best.agent.name}` : ''}.`,
      focus: { agentId: best.agent.id, file: best.node.id },
      ok: true,
    };
  }

  /** The first file whose name matches what follows « fichier », on the base branch. */
  private async openFile(said: string): Promise<VoiceResponse> {
    // « app point tsx » is « app.tsx »; the name search ignores spaces.
    const name = said
      .replace(/^.*?\bfichier\b/, '')
      .replace(/\bpoint\b/g, '.')
      .trim();
    if (!name) return reply('file', 'Quel fichier veux-tu ouvrir ?', false);
    const [first] = (await this.orchestrator.explorerSearch(undefined, name, false)).hits;
    if (!first) return reply('file', `Je ne trouve pas de fichier « ${name} ».`, false);
    return { intent: 'file', reply: `J’ouvre ${first.path}.`, file: first.path, ok: true };
  }

  /** Agent named in the sentence (« agent 2 », « deuxième agent », its name), else context. */
  private findAgent(said: string, contextAgentId?: string, required?: true): AgentInfo;
  private findAgent(
    said: string,
    contextAgentId: string | undefined,
    required: false,
  ): AgentInfo | undefined;
  private findAgent(said: string, contextAgentId?: string, required = true): AgentInfo | undefined {
    const agents = this.orchestrator.list();
    const byNumber =
      said.match(/\bagent (\d+|[a-z]+)\b/)?.[1] ??
      said.match(/\b([a-z]+(?:ieme|ier|iere|ond|onde)) agent\b/)?.[1];
    const number = byNumber && (Number(byNumber) || NUMBERS[byNumber]);
    if (number) {
      if (agents[number - 1]) return agents[number - 1];
      // Never fall back to another agent: the action could hit the wrong one.
      throw new HttpError(
        404,
        agents.length === 0
          ? 'Il n’y a aucun agent pour le moment.'
          : `Il n’y a pas d’agent ${number} : il y en a ${agents.length}.`,
      );
    }
    const byName = agents
      .filter((a) => {
        const name = normalize(a.name);
        return name && new RegExp(`\\b${name}\\b`).test(said);
      })
      .sort((a, b) => b.name.length - a.name.length)[0];
    if (byName) return byName;
    if (!required) return undefined;
    const context = agents.find((a) => a.id === contextAgentId);
    if (context) return context;
    if (agents.length === 1) return agents[0];
    throw new HttpError(
      400,
      agents.length === 0 ? 'Il n’y a aucun agent pour le moment.' : 'De quel agent parles-tu ?',
    );
  }

  /**
   * « Dis au chef de projet : ajoute une page contact », « Demande au testeur de lancer les
   * tests », « Réponds oui à Pied »: the agent (by name, role or number) and the words to type
   * in its terminal, kept as they were said.
   */
  private findMessage(text: string): { agent: AgentInfo; text: string } | undefined {
    const folded = fold(text);
    const answer = /^\s*(?:reponds?|reponse)\s+(oui|non)\s+(?:a|au|aux)\s+/.exec(folded);
    if (answer) {
      const target = this.agentAt(folded.slice(answer[0].length));
      return { agent: target.agent, text: answer[1] };
    }
    const lead = /^\s*(?:dis|demande|ecris|reponds?|transmets|explique)\s+(?:a|au|aux)\s+/.exec(
      folded,
    );
    if (!lead) return undefined;
    const target = this.agentAt(folded.slice(lead[0].length));
    const words = text
      .slice(lead[0].length + target.length)
      .replace(/^[\s,:;.!?«»"-]+/, '')
      // « demande au testeur de lancer les tests » → « lancer les tests »
      .replace(/^(?:de\s+|d['’]\s*|que\s+|qu['’]\s*)/i, '')
      .replace(/[\s»"]+$/, '')
      .trim();
    if (!words) throw new HttpError(400, `Que dois-je écrire à ${target.agent.name} ?`);
    return { agent: target.agent, text: words };
  }

  /**
   * The agent named at the start of `folded` (folded text): « l'agent 2 », its name, or its
   * role (« chef de projet », « testeur », « chef », « chef design »), and how many characters
   * that took.
   */
  private agentAt(folded: string): { agent: AgentInfo; length: number } {
    const agents = this.orchestrator.list();
    const article = /^(?:(?:l|la|le|les)\s+)?/.exec(folded)?.[0] ?? '';
    const rest = folded.slice(article.length);
    const numbered = /^agent\s+(\d+|[a-z]+)\b/.exec(rest);
    const number = numbered && (Number(numbered[1]) || NUMBERS[numbered[1]]);
    if (numbered && number) {
      const agent = agents[number - 1];
      if (!agent) throw new HttpError(404, `Il n’y a pas d’agent ${number}.`);
      return { agent, length: article.length + numbered[0].length };
    }
    // Every way to name each agent; the longest match wins.
    const matches: { agent: AgentInfo; length: number }[] = [];
    const named = /^agent\s+/.exec(rest)?.[0] ?? '';
    for (const agent of agents) {
      const names = [normalize(agent.name)];
      if (agent.role) {
        const role = normalize(agent.role.name);
        names.push(role, agent.role.id.replace(/-/g, ' '));
        // « Le chef » alone is the chef de projet; a chef d'équipe is « le chef design ».
        if (agent.role.leads === 'team') names.push(...leadNames(agent.role.team));
        else names.push(role.split(' ')[0]);
      }
      for (const name of names.filter(Boolean)) {
        for (const prefix of [named, '']) {
          const words = new RegExp(`^${prefix}${name.split(' ').join('\\s+')}\\b`).exec(rest);
          if (words) matches.push({ agent, length: article.length + words[0].length });
        }
      }
    }
    const longest = Math.max(0, ...matches.map((m) => m.length));
    const best = [...new Set(matches.filter((m) => m.length === longest).map((m) => m.agent))];
    if (best.length === 1) return { agent: best[0], length: longest };
    throw new HttpError(
      400,
      best.length > 1
        ? `Plusieurs agents répondent à ce nom : ${best.map((a) => a.name).join(', ')}.`
        : 'Je ne trouve pas cet agent. Dis son nom, son rôle ou son numéro.',
    );
  }

  private ask(intent: VoiceIntent, question: string, run: () => Promise<string>): VoiceResponse {
    const expiresAt = Date.now() + CONFIRM_MS;
    this.pending = { question, expiresAt, run };
    return { intent, reply: question, confirmation: { question, expiresAt }, ok: false };
  }
}

/** The one thing to know about an agent, for the overview of every agent. */
export function brief(agent: AgentInfo): string {
  return `${agent.name} : ${briefState(agent)}.`;
}

function briefState(agent: AgentInfo): string {
  const { build, merge, activity } = agent;
  if (activity.state === 'waiting') return 'attend ta réponse';
  if (merge.conflicts.length > 0) return 'conflit à résoudre';
  if (build.status === 'building' || build.stale) return 'build en cours';
  if (build.status === 'failed') return 'le build échoue';
  if (agent.commitsAhead > 0 && agent.changedFiles.length === 0) return 'prêt à fusionner';
  if (activity.state === 'working') return 'travaille';
  if (agent.changedFiles.length > 0) return 'modifications à commiter';
  return 'rien de nouveau';
}

/** Spoken summary of an agent's state. */
export function describe(agent: AgentInfo, base: string): string {
  const parts = [buildText(agent.build)];
  // What needs the user comes first.
  if (agent.activity.state === 'waiting') {
    parts.unshift(
      `attend ta réponse${agent.activity.question ? ` : ${agent.activity.question}` : ''}`,
    );
  }
  if (agent.merge.conflicts.length > 0) {
    parts.push(`conflit avec ${base} dans ${agent.merge.conflicts.map(short).join(', ')}`);
  }
  const changed = agent.changedFiles.length;
  if (changed > 0) {
    parts.push(
      `${changed} fichier${changed > 1 ? 's' : ''} modifié${changed > 1 ? 's' : ''} pas encore commité${changed > 1 ? 's' : ''}`,
    );
  }
  if (agent.commitsAhead > 0) {
    parts.push(
      `${agent.commitsAhead} commit${agent.commitsAhead > 1 ? 's' : ''} prêt${agent.commitsAhead > 1 ? 's' : ''} à fusionner`,
    );
  }
  if (agent.commitsBehind > 0) parts.push(`en retard de ${agent.commitsBehind} sur ${base}`);
  if (changed === 0 && agent.commitsAhead === 0) parts.push('aucune modification');
  return `${agent.name} : ${parts.join(', ')}.`;
}

function buildText(build: AgentInfo['build']): string {
  if (build.status === 'building' || build.stale) return 'build en cours';
  if (build.status === 'failed') {
    const files = [
      ...new Set(build.errors.map((e) => e.match(/([\w./-]+\.\w+)\(\d+/)?.[1]).filter(Boolean)),
    ];
    const count = build.errors.length;
    return `le build échoue, ${count} erreur${count > 1 ? 's' : ''}${files.length ? ` dans ${files.map((f) => short(f!)).join(', ')}` : ''}`;
  }
  if (build.status === 'success') return 'build réussi';
  return 'pas encore de build';
}

/** Words that carry the meaning: no articles, no « nœud », « fichier »… */
function keywords(text: string): string {
  return normalize(text)
    .replace(
      /\b(le|la|les|l|un|une|du|de|d|des|sur|moi|noeud|composant|fichier|element|module|stp|s il te plait)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/** How well a node matches the spoken name: its label, file name or CamelCase words. */
function matchScore(target: string, node: GraphNode): number {
  const name = node.id
    .split('/')
    .pop()!
    .replace(/\.\w+$/, '');
  const candidates = [node.label, name, name.replace(/([a-z])([A-Z])/g, '$1 $2')]
    .map(keywords)
    .filter(Boolean);
  if (candidates.includes(target)) return 3;
  if (candidates.some((c) => c.includes(target) || target.includes(c))) return 2;
  return 0;
}

function reply(intent: VoiceIntent, text: string, ok: boolean): VoiceResponse {
  return { intent, reply: text, ok };
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** « chef design », « chef de l'équipe design », « chef du design »… for the chef of a team. */
function leadNames(team: { id: string; name: string } | undefined): string[] {
  if (!team) return [];
  const words = new Set([team.id.replace(/-/g, ' '), normalize(team.name).replace(/^equipe /, '')]);
  return [...words].flatMap((w) =>
    ['', 'd equipe ', 'de l equipe ', 'du ', 'de ', 'de la '].map((link) => `chef ${link}${w}`),
  );
}

/** Lowercase, no accents or punctuation: « Où en est l'agent 2 ? » → « ou en est l agent 2 ». */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Lowercase without accents or punctuation, one character for each character of the text, so
 * that a position in it is the same position in the original.
 */
function fold(text: string): string {
  return text
    .split('')
    .map((c) => {
      const base = c.normalize('NFD').charAt(0).toLowerCase();
      return /[a-z0-9]/.test(base) ? base : ' ';
    })
    .join('');
}

function short(file: string): string {
  return file.split('/').pop() ?? file;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function host(url: string): string {
  return url.match(/^\w+:\/\/([^/]+)/)?.[1] ?? url.match(/^git@([^:]+):/)?.[1] ?? url;
}
