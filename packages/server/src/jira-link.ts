import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BOARD_COLUMNS,
  type BoardCard,
  type BoardColumn,
  type BoardState,
  type CardPriority,
  type JiraCategory,
  type JiraLinkState,
} from '@multi-ide/shared';
import type { Board, JiraTicket } from './board.js';
import { JiraClient, JiraError, type JiraAccess, type JiraIssue } from './jira.js';

/** Columns of the board for each category of Jira status, until the person changes them. */
export const DEFAULT_JIRA_COLUMNS: Record<JiraCategory, BoardColumn> = {
  new: 'backlog',
  indeterminate: 'doing',
  done: 'done',
};

/** How often the project followed is read again: Jira cannot reach a local Polyagent. */
export const JIRA_SYNC_MS = 2 * 60_000;

interface Stored {
  project?: string;
  columns?: Partial<Record<JiraCategory, BoardColumn>>;
  criteriaField?: string;
  /** The writes to Jira go at once instead of waiting for the person. */
  autoWrite?: boolean;
}

/**
 * A project of Polyagent following a project of Jira (ADR-0051): its tickets come onto the
 * board, read again every 2 minutes. Kept in `jira.json` in the state folder.
 */
export class JiraLink {
  private stored: Stored = {};
  private loaded = false;
  private timer?: NodeJS.Timeout;
  private running?: Promise<JiraLinkState['lastSync']>;
  private lastSync?: JiraLinkState['lastSync'];

  constructor(
    private readonly file: string,
    private readonly board: Board,
    private readonly access: () => JiraAccess | undefined,
    private readonly client: (access: JiraAccess) => JiraClient = (a) => new JiraClient(a),
  ) {}

  static fileIn(statePath: string): string {
    return path.join(statePath, 'jira.json');
  }

  async state(): Promise<JiraLinkState> {
    await this.load();
    return {
      project: this.stored.project,
      columns: this.columns(),
      criteriaField: this.stored.criteriaField,
      lastSync: this.lastSync,
      access: Boolean(this.access()),
      autoWrite: Boolean(this.stored.autoWrite),
    };
  }

  /** Follows a Jira project (none: follows no more), with its columns and criteria field. */
  async set(input: {
    project?: unknown;
    columns?: unknown;
    criteriaField?: unknown;
    autoWrite?: unknown;
  }): Promise<JiraLinkState> {
    await this.load();
    const next: Stored = { ...this.stored };
    if (input.project !== undefined) {
      const key = String(input.project ?? '')
        .trim()
        .toUpperCase();
      if (key && !/^[A-Z][A-Z0-9_]{0,49}$/.test(key)) {
        throw new JiraError(400, `Clé de projet Jira invalide : ${key}`);
      }
      next.project = key || undefined;
    }
    if (input.columns !== undefined) {
      const columns = (input.columns ?? {}) as Record<string, unknown>;
      next.columns = {};
      for (const category of ['new', 'indeterminate', 'done'] as const) {
        const column = columns[category];
        if (column === undefined) continue;
        if (!BOARD_COLUMNS.includes(column as BoardColumn)) {
          throw new JiraError(400, `Colonne inconnue pour ${category} : ${String(column)}`);
        }
        next.columns[category] = column as BoardColumn;
      }
    }
    if (input.autoWrite !== undefined) next.autoWrite = input.autoWrite === true || undefined;
    if (input.criteriaField !== undefined) {
      const field = String(input.criteriaField ?? '').trim();
      if (field && !/^[\w.-]{1,80}$/.test(field)) {
        throw new JiraError(400, `Champ Jira invalide : ${field}`);
      }
      next.criteriaField = field || undefined;
    }
    this.stored = next;
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(this.stored, null, 2));
    if (!this.stored.project) this.lastSync = undefined;
    this.schedule();
    return this.state();
  }

  /** Reads the project followed now; one reading at a time. */
  async sync(): Promise<JiraLinkState['lastSync']> {
    this.running ??= this.read().finally(() => (this.running = undefined));
    return this.running;
  }

  /** Reads again every 2 minutes while a project is followed and an access is saved. */
  async start(): Promise<void> {
    await this.load();
    this.schedule();
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /**
   * After a change of the board: a card of Jira whose column no longer matches its status, or
   * done in Polyagent without its end comment, gets what to write to Jira. It is sent at once
   * with `autoWrite`, otherwise it waits for the person (ADR-0051).
   */
  async review(state: BoardState): Promise<void> {
    await this.load();
    if (!this.stored.project || !this.access()) return;
    for (const card of state.cards) {
      if (!card.jira) continue;
      const category = categoryOfColumn(card.column, this.columns());
      const wanted: { category?: JiraCategory; comment?: string } = {};
      if (category !== card.jira.category) wanted.category = category;
      if (card.column === 'done' && card.mergedAt && !card.jira.commented) {
        wanted.comment = endComment(card);
      }
      const none = !wanted.category && !wanted.comment;
      if (none && !card.jira.pending) continue;
      if (JSON.stringify(wanted) === JSON.stringify(card.jira.pending ?? {})) continue;
      if (!none && this.stored.autoWrite) {
        await this.board.setJiraPending(card.id, wanted);
        await this.send(card.id).catch(() => undefined);
        continue;
      }
      await this.board.setJiraPending(card.id, none ? undefined : wanted);
    }
  }

  /** Writes to Jira what a card waits for: the transition, then the end comment. */
  async send(cardId: string): Promise<void> {
    const card = await this.board.card(cardId);
    const access = this.access();
    if (!card?.jira?.pending) throw new JiraError(409, 'Rien à écrire dans Jira pour cette carte');
    if (!access) throw new JiraError(400, 'Pas d’accès à Jira dans les réglages');
    const jira = this.client(access);
    const { key, pending } = card.jira;
    if (pending.category && !(await jira.transitionTo(key, pending.category))) {
      throw new JiraError(
        409,
        `Le workflow de ${key} n’a pas de transition vers ce statut depuis son statut actuel`,
      );
    }
    if (pending.comment) await jira.comment(key, pending.comment);
    await this.board.jiraWritten(cardId, {
      category: pending.category,
      commented: Boolean(pending.comment),
    });
  }

  /**
   * Makes a Jira ticket of each card created from a cutting (ADR-0057), on the person's
   * explicit choice, and ties the card to it: the import then finds it and adds no second card.
   * Stops at the first refusal of Jira: the cards left stay on the board without a ticket.
   */
  async createTickets(cards: BoardCard[]): Promise<{ created: string[]; error?: string }> {
    await this.load();
    const access = this.access();
    const project = this.stored.project;
    if (!project) throw new JiraError(400, 'Ce projet ne suit pas de projet Jira');
    if (!access) throw new JiraError(400, 'Pas d’accès à Jira dans les réglages');
    const jira = this.client(access);
    const created: string[] = [];
    for (const card of cards) {
      if (card.jira) continue;
      try {
        const key = await jira.saveIssue({
          project,
          title: card.title,
          description: card.description ?? '',
          criteria: card.criteria.map((c) => c.text),
        });
        await this.board.linkJira(card.id, { key, url: `${access.site}/browse/${key}` });
        created.push(key);
      } catch (err) {
        return { created, error: (err as Error).message };
      }
    }
    return { created };
  }

  /** The person keeps Jira as it is: what the card waited for is dropped. */
  async ignore(cardId: string): Promise<void> {
    const card = await this.board.card(cardId);
    if (!card?.jira) throw new JiraError(404, 'Carte introuvable ou sans ticket Jira');
    // Taken as written, so that it is not proposed again for the same column.
    await this.board.jiraWritten(cardId, {
      category: categoryOfColumn(card.column, this.columns()),
      commented: Boolean(card.jira.pending?.comment) || card.jira.commented,
    });
  }

  private schedule(): void {
    this.stop();
    if (!this.stored.project) return;
    this.timer = setInterval(() => {
      if (this.access()) void this.sync().catch(() => undefined);
    }, JIRA_SYNC_MS);
    this.timer.unref();
    if (this.access()) void this.sync().catch(() => undefined);
  }

  private async read(): Promise<JiraLinkState['lastSync']> {
    await this.load();
    const access = this.access();
    const project = this.stored.project;
    const at = Date.now();
    if (!project) return undefined;
    if (!access) {
      this.lastSync = { at, created: 0, updated: 0, error: 'Pas d’accès à Jira dans les réglages' };
      return this.lastSync;
    }
    try {
      const field = this.stored.criteriaField;
      const issues = await this.client(access).issues(project, field ? [field] : []);
      const result = await this.board.syncJira(
        issues.map((issue) => ticketOf(issue, field)),
        this.columns(),
      );
      this.lastSync = { at, ...result };
    } catch (err) {
      this.lastSync = { at, created: 0, updated: 0, error: (err as Error).message };
    }
    return this.lastSync;
  }

  private columns(): Record<JiraCategory, BoardColumn> {
    return { ...DEFAULT_JIRA_COLUMNS, ...this.stored.columns };
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    try {
      this.stored = JSON.parse(await fs.readFile(this.file, 'utf8')) as Stored;
    } catch {
      // Not linked yet.
    }
    this.loaded = true;
  }
}

/** The category of Jira status a column stands for: the one mapped to it, else by its place. */
export function categoryOfColumn(
  column: BoardColumn,
  columns: Record<JiraCategory, BoardColumn>,
): JiraCategory {
  const mapped = (Object.keys(columns) as JiraCategory[]).find((c) => columns[c] === column);
  if (mapped) return mapped;
  return column === 'done'
    ? 'done'
    : column === 'backlog' || column === 'todo'
      ? 'new'
      : 'indeterminate';
}

/** The end comment of a card done in Polyagent, in Markdown. */
export function endComment(card: BoardCard): string {
  const lines = ['Terminé dans Polyagent : travail fusionné, build vert.'];
  if (card.criteria.length > 0) {
    lines.push('Critères d’acceptation vérifiés :');
    for (const c of card.criteria) lines.push(`- ${c.text}`);
  }
  if (card.agents.length > 0) lines.push(`Agents : ${card.agents.join(', ')}.`);
  return lines.join('\n');
}

/** A Jira ticket as the board takes it: criteria from the field, else from the description. */
export function ticketOf(issue: JiraIssue, criteriaField?: string): JiraTicket {
  const fromField = criteriaField ? listItems(issue.extra[criteriaField] ?? '') : [];
  return {
    key: issue.key,
    url: issue.url,
    title: issue.title,
    description: issue.description,
    criteria: fromField.length > 0 ? fromField : criteriaSection(issue.description),
    status: issue.status,
    category: issue.category,
    priority: priorityOf(issue.priority),
  };
}

/** Highest and High: haute; Low and Lowest: basse; the rest: normale (any language). */
export function priorityOf(name: string | undefined): CardPriority {
  const value = (name ?? '').toLowerCase();
  if (/highest|high|haute|élevée|critique|critical|blocker|bloquant|urgent/.test(value)) {
    return 'haute';
  }
  if (/lowest|low|basse|faible|minor|mineur|trivial/.test(value)) return 'basse';
  return 'normale';
}

/**
 * The items of the « Critères d'acceptation » (or « Acceptance criteria ») part of a
 * description: the list under that heading or line, up to the next heading.
 */
export function criteriaSection(markdown: string): string[] {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) =>
    /^\s*(#{1,6}\s*)?\**\s*(crit[eè]res? d['’]acceptation|acceptance criteria)\b/i.test(line),
  );
  if (start < 0) return [];
  const rest: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^\s*#{1,6}\s/.test(line)) break;
    rest.push(line);
  }
  return listItems(rest.join('\n'));
}

/** The items of a Markdown list; without a list, the non-empty lines. */
function listItems(markdown: string): string[] {
  const lines = markdown
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const items = lines
    .filter((l) => /^([-*+]|\d+[.)])\s+/.test(l))
    .map((l) =>
      l
        .replace(/^([-*+]|\d+[.)])\s+/, '')
        .replace(/^\[[ xX]\]\s*/, '')
        .trim(),
    );
  return (items.length > 0 ? items : lines).filter(Boolean);
}
