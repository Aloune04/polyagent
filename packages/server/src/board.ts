import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BOARD_COLUMNS,
  type BoardCard,
  type BoardColumn,
  type BoardDraft,
  type BoardState,
  type CardPriority,
  type Criterion,
  type Difficulty,
  type DraftCard,
  type JiraCategory,
  type Sprint,
} from '@multi-ide/shared';

/** A Jira ticket as the board takes it (ADR-0051). */
export interface JiraTicket {
  key: string;
  url: string;
  title: string;
  description: string;
  criteria: string[];
  status: string;
  category: JiraCategory;
  priority: CardPriority;
}

/** A request the board refuses: the message is for the person (HTTP 400 or 409). */
export class BoardError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

const TITLE_LIMIT = 200;
const DESCRIPTION_LIMIT = 10_000;
const CRITERIA_LIMIT = 30;
const CRITERION_LIMIT = 500;
const GOAL_LIMIT = 300;
/** Cards proposed at most in one cutting. */
const DRAFT_LIMIT = 60;
const PRIORITIES: readonly CardPriority[] = ['haute', 'normale', 'basse'];

/** What may be given when a card is created or changed. */
export interface CardInput {
  title?: unknown;
  description?: unknown;
  criteria?: unknown;
  team?: unknown;
  priority?: unknown;
  difficulty?: unknown;
  column?: unknown;
  sprint?: unknown;
}

/** A card of the directeur in autonomy (ADR-0089). */
export interface DirectorCardInput extends CardInput {
  /** The end criterion it serves. */
  criterion: string;
  /** What keeps it for the person: it is then only proposed, in the draft. */
  reserved?: string;
}

interface Stored extends BoardState {
  /** Cards taken off the board, kept with their history (ADR-0050). */
  abandoned: (BoardCard & { abandonedAt: number })[];
}

/**
 * The agile board of a project (ADR-0050): cards in fixed columns, optional sprints. Kept in
 * `tableau.json` in the state folder, never in the repository. A card goes to « Terminé » only
 * once its work is merged with a green build and all its criteria are checked.
 */
export class Board {
  private data: Stored = { cards: [], sprints: [], abandoned: [] };
  private loaded = false;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly onChange: (state: BoardState) => void = () => {},
  ) {}

  static fileIn(statePath: string): string {
    return path.join(statePath, 'tableau.json');
  }

  async state(): Promise<BoardState> {
    await this.load();
    return this.snapshot();
  }

  /** A card, abandoned ones included (they keep their history). */
  async card(id: string): Promise<BoardCard | undefined> {
    await this.load();
    return this.data.cards.find((c) => c.id === id) ?? this.data.abandoned.find((c) => c.id === id);
  }

  create(input: CardInput): Promise<BoardCard> {
    return this.change(() => this.add(input));
  }

  /**
   * The cards of the directeur in autonomy (ADR-0089), all or none: on the board, or in the draft
   * for those reserved to the person. Refused past `limit` open cards, and for a title already
   * there or taken off the board by the person.
   */
  createByDirector(
    inputs: DirectorCardInput[],
    limit: number,
  ): Promise<{ created: BoardCard[]; proposed: DraftCard[] }> {
    return this.change(() => {
      const created: BoardCard[] = [];
      const proposed: DraftCard[] = [];
      const key = (title: string) => title.trim().toLowerCase();
      const known = new Set(
        [...this.data.cards, ...this.data.abandoned, ...(this.data.draft?.cards ?? [])].map((c) =>
          key(c.title),
        ),
      );
      for (const input of inputs) {
        const title = text(input.title, 'Titre', TITLE_LIMIT, true)!;
        if (known.has(key(title))) {
          throw new BoardError(409, `Carte déjà créée, proposée ou retirée : « ${title} »`);
        }
        known.add(key(title));
        const director = { criterion: input.criterion };
        if (!input.reserved) {
          const card = this.add({ ...input, column: 'todo' });
          card.director = director;
          created.push(card);
          continue;
        }
        const description = text(input.description, 'Description', DESCRIPTION_LIMIT);
        const team = text(input.team, 'Équipe', 60);
        proposed.push({
          id: this.newId('b'),
          title,
          criteria: criteriaOf(input.criteria).map((c) => c.text),
          inSprint: false,
          description: [description, `Réservé à la personne : ${input.reserved}.`]
            .filter(Boolean)
            .join('\n\n'),
          ...(team ? { team } : {}),
          ...(input.difficulty === undefined ? {} : { difficulty: difficultyOf(input.difficulty) }),
          director,
        });
      }
      const open = this.data.cards.filter((c) => c.column !== 'done' && c.column !== 'validation');
      if (created.length > 0 && open.length > limit) {
        throw new BoardError(
          409,
          `${limit} cartes ouvertes au plus : il y en a ${open.length - created.length}, fais-les avancer d’abord`,
        );
      }
      if (proposed.length > 0) {
        const draft = this.data.draft;
        const cards = [...(draft?.cards ?? []), ...proposed];
        if (cards.length > DRAFT_LIMIT) {
          throw new BoardError(
            409,
            `${DRAFT_LIMIT} cartes proposées au plus : la personne choisira`,
          );
        }
        this.data.draft = { ...(draft ?? { author: 'Directeur' }), at: Date.now(), cards };
      }
      return { created, proposed };
    });
  }

  /** Adds a card, inside a change. */
  private add(input: CardInput): BoardCard {
    const title = text(input.title, 'Titre', TITLE_LIMIT, true)!;
    const column = input.column === undefined ? 'backlog' : columnOf(input.column);
    if (column !== 'backlog' && column !== 'todo') {
      throw new BoardError(400, 'Une nouvelle carte va dans Backlog ou À faire');
    }
    const now = Date.now();
    const card: BoardCard = {
      id: this.newId('c'),
      title,
      criteria: criteriaOf(input.criteria ?? []),
      priority: input.priority === undefined ? 'normale' : priorityOf(input.priority),
      column,
      rank: this.nextRank(column),
      agents: [],
      createdAt: now,
      updatedAt: now,
    };
    this.apply(card, input, ['description', 'team', 'difficulty', 'sprint']);
    this.data.cards.push(card);
    return card;
  }

  /** Changes what the person (or the chef) may change: not its column, nor its checks. */
  update(id: string, input: CardInput): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      if (input.title !== undefined) card.title = text(input.title, 'Titre', TITLE_LIMIT, true)!;
      if (input.priority !== undefined) card.priority = priorityOf(input.priority);
      if (input.criteria !== undefined) card.criteria = criteriaOf(input.criteria, card.criteria);
      this.apply(card, input, ['description', 'team', 'difficulty', 'sprint']);
      card.updatedAt = Date.now();
      return card;
    });
  }

  /**
   * Moves a card to a column, at a place in it (the end without one). « Terminé » only once its
   * work is merged and all its criteria are checked.
   */
  move(id: string, columnInput: unknown, rank?: unknown): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      const column = columnOf(columnInput);
      if (column === 'done') {
        const missing = doneBlocker(card);
        if (missing) throw new BoardError(409, missing);
      }
      const others = this.data.cards
        .filter((c) => c.column === column && c !== card)
        .sort((a, b) => a.rank - b.rank);
      const at =
        typeof rank === 'number' && Number.isInteger(rank)
          ? Math.max(0, Math.min(rank, others.length))
          : others.length;
      others.splice(at, 0, card);
      others.forEach((c, i) => (c.rank = i));
      // The column it leaves closes the gap.
      if (card.column !== column) {
        this.data.cards
          .filter((c) => c.column === card.column && c !== card)
          .sort((x, y) => x.rank - y.rank)
          .forEach((c, i) => (c.rank = i));
      }
      card.column = column;
      card.updatedAt = Date.now();
      return card;
    });
  }

  /** Checks or unchecks a criterion: the person's call, after seeing the preview. */
  check(id: string, criterionId: string, checked: boolean): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      const criterion = card.criteria.find((c) => c.id === criterionId);
      if (!criterion) throw new BoardError(404, 'Critère introuvable');
      criterion.checked = checked;
      // A card done whose criterion is unchecked again is no longer done.
      if (!checked && card.column === 'done') card.column = 'validation';
      card.updatedAt = Date.now();
      return card;
    });
  }

  /**
   * The result of a declared check on an agent (ADR-0042): the criteria it carries on the
   * agent's cards are checked when it passes, unchecked when it fails (a card done goes back to
   * validation). Nothing is written when nothing changes.
   */
  async verificationResult(agentId: string, checkId: string, passed: boolean): Promise<void> {
    await this.load();
    const stale = (card: BoardCard) =>
      card.agents.includes(agentId) &&
      card.criteria.some((c) => c.verification === checkId && c.checked !== passed);
    if (!this.data.cards.some(stale)) return;
    await this.change(() => {
      for (const card of this.data.cards.filter(stale)) {
        for (const c of card.criteria) if (c.verification === checkId) c.checked = passed;
        if (!passed && card.column === 'done') card.column = 'validation';
        card.updatedAt = Date.now();
      }
    });
  }

  /** Takes a card off the board; it keeps its history. */
  abandon(id: string): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      this.data.cards = this.data.cards.filter((c) => c !== card);
      this.data.abandoned.push({ ...card, abandonedAt: Date.now() });
      return card;
    });
  }

  /** Ties an agent to a card: it works on it (ADR-0050). */
  attachAgent(id: string, agentId: string): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      if (!card.agents.includes(agentId)) card.agents.push(agentId);
      card.updatedAt = Date.now();
      return card;
    });
  }

  /**
   * Moves a card forward on its own, from what its agents do: never back, never to done, which
   * stays the person's (ADR-0050). Nothing when it is already there or further.
   */
  async advance(id: string, to: Exclude<BoardColumn, 'backlog' | 'done'>): Promise<void> {
    const card = (await this.state()).cards.find((c) => c.id === id);
    if (!card || BOARD_COLUMNS.indexOf(card.column) >= BOARD_COLUMNS.indexOf(to)) return;
    await this.move(id, to);
  }

  /**
   * Sends a card back to « En cours » (ADR-0058): a build gone red in its tests, its review or
   * its validation. Counted on the card, to see what sticks. Nothing before « Tests ».
   */
  async sendBack(id: string): Promise<void> {
    const card = (await this.state()).cards.find((c) => c.id === id);
    const from = card ? BOARD_COLUMNS.indexOf(card.column) : -1;
    if (from < BOARD_COLUMNS.indexOf('tests') || card?.column === 'done') return;
    await this.move(id, 'doing');
    await this.change(() => {
      const moved = this.require(id);
      moved.returns = (moved.returns ?? 0) + 1;
    });
  }

  /**
   * Brings the tickets of a Jira project onto the board (ADR-0051). A new ticket becomes a card in
   * the column of its status category. A known one takes Jira's title, description and criteria
   * (a criterion that stays keeps its check); it moves only when its category changed in Jira, so
   * that what Polyagent did meanwhile stays. Jira is the source of the tickets: a ticket done there
   * goes to done here.
   */
  syncJira(
    issues: JiraTicket[],
    columns: Record<JiraCategory, BoardColumn>,
  ): Promise<{ created: number; updated: number }> {
    return this.change(() => {
      let created = 0;
      let updated = 0;
      for (const issue of issues) {
        const card = this.data.cards.find((c) => c.jira?.key === issue.key);
        const jira = {
          key: issue.key,
          url: issue.url,
          status: issue.status,
          category: issue.category,
        };
        const criteria = issue.criteria
          .slice(0, CRITERIA_LIMIT)
          .map((t) => t.slice(0, CRITERION_LIMIT));
        if (this.data.abandoned.some((c) => c.jira?.key === issue.key)) continue;
        if (!card) {
          const column = columns[issue.category];
          const now = Date.now();
          this.data.cards.push({
            id: this.newId('c'),
            title: issue.title.slice(0, TITLE_LIMIT) || issue.key,
            description: issue.description.slice(0, DESCRIPTION_LIMIT) || undefined,
            criteria: criteriaOf(criteria),
            priority: issue.priority,
            column,
            rank: this.nextRank(column),
            agents: [],
            createdAt: now,
            updatedAt: now,
            jira,
          });
          created += 1;
          continue;
        }
        const before = JSON.stringify(card);
        card.title = issue.title.slice(0, TITLE_LIMIT) || issue.key;
        card.description = issue.description.slice(0, DESCRIPTION_LIMIT) || undefined;
        card.criteria = criteriaOf(criteria, card.criteria);
        card.priority = issue.priority;
        if (card.jira?.category !== issue.category) {
          const column = columns[issue.category];
          if (column !== card.column) {
            card.column = column;
            card.rank = this.nextRank(column);
          }
        }
        card.jira = jira;
        if (JSON.stringify(card) !== before) {
          card.updatedAt = Date.now();
          updated += 1;
        }
      }
      return { created, updated };
    });
  }

  /** What Polyagent would write to Jira for a card, waiting for the person (ADR-0051). */
  setJiraPending(
    id: string,
    pending: { category?: JiraCategory; comment?: string } | undefined,
  ): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      if (!card.jira) throw new BoardError(409, 'Cette carte ne suit pas de ticket Jira');
      card.jira.pending = pending;
      return card;
    });
  }

  /**
   * A card of Polyagent now followed by the Jira ticket made from it (ADR-0057): the import then
   * finds it by its key and adds no second card.
   */
  linkJira(id: string, ticket: { key: string; url: string }): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      card.jira = { key: ticket.key, url: ticket.url, status: 'À faire', category: 'new' };
      card.updatedAt = Date.now();
      return card;
    });
  }

  /** What was written to Jira: its status category now, and whether the end comment went. */
  jiraWritten(id: string, done: { category?: JiraCategory; commented?: boolean }): Promise<void> {
    return this.change(() => {
      const card = this.require(id);
      if (!card.jira) return;
      if (done.category) card.jira.category = done.category;
      if (done.commented) card.jira.commented = true;
      card.jira.pending = undefined;
    });
  }

  /** Records that the card's work is merged with a green build (from the merge itself). */
  markMerged(id: string): Promise<BoardCard> {
    return this.change(() => {
      const card = this.require(id);
      card.mergedAt = Date.now();
      card.updatedAt = card.mergedAt;
      return card;
    });
  }

  createSprint(goalInput: unknown, endsInput?: unknown): Promise<Sprint> {
    return this.change(() => {
      const goal = text(goalInput, 'Objectif', GOAL_LIMIT, true)!;
      const sprint: Sprint = { id: this.newId('s'), goal };
      if (endsInput !== undefined && endsInput !== null && endsInput !== '') {
        if (typeof endsInput !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(endsInput)) {
          throw new BoardError(400, 'Date de fin invalide : AAAA-MM-JJ');
        }
        sprint.ends = endsInput;
      }
      this.data.sprints.push(sprint);
      return sprint;
    });
  }

  /**
   * A cutting of the ADRs into cards (ADR-0057, part 4), shown as a draft above the board until
   * the person keeps it: a new one replaces the previous.
   */
  setDraft(
    input: { cards?: unknown; sprint?: unknown; author?: string },
    estimate: (difficulty?: Difficulty) => number | undefined = () => undefined,
  ): Promise<BoardDraft> {
    return this.change(() => {
      if (!Array.isArray(input.cards) || input.cards.length === 0) {
        throw new BoardError(400, 'Il faut au moins une carte');
      }
      if (input.cards.length > DRAFT_LIMIT) {
        throw new BoardError(400, `${DRAFT_LIMIT} cartes au plus par découpage`);
      }
      const cards = input.cards.map((raw): DraftCard => {
        const c = (raw ?? {}) as Record<string, unknown>;
        const difficulty =
          c.difficulty === undefined || c.difficulty === null
            ? undefined
            : difficultyOf(c.difficulty);
        const estimateMs = estimate(difficulty);
        const description = text(c.description, 'Description', DESCRIPTION_LIMIT);
        const team = text(c.team, 'Équipe', 60);
        const adr = text(c.adr, 'ADR', 200);
        return {
          id: this.newId('b'),
          title: text(c.title, 'Titre', TITLE_LIMIT, true)!,
          criteria: criteriaOf(c.criteria ?? []).map((k) => k.text),
          inSprint: c.inSprint === true,
          ...(description ? { description } : {}),
          ...(team ? { team } : {}),
          ...(difficulty ? { difficulty } : {}),
          ...(adr ? { adr } : {}),
          ...(estimateMs ? { estimateMs } : {}),
        };
      });
      // What the directeur left for the person in autonomy still waits for her (ADR-0089).
      const waiting = this.data.draft?.cards.filter((c) => c.director) ?? [];
      const draft: BoardDraft = {
        at: Date.now(),
        cards: [...waiting, ...cards],
        ...(input.author ? { author: input.author } : {}),
      };
      const sprint = sprintOf(input.sprint);
      if (sprint) draft.sprint = sprint;
      this.data.draft = draft;
      return draft;
    });
  }

  /**
   * The person keeps the draft: its cards listed become cards of the board (« À faire » for
   * those of the sprint, « Backlog » for the others), and the sprint is created when it has
   * cards. The other cards are dropped with the draft.
   */
  commitDraft(
    input: { cards?: unknown; sprint?: unknown },
    today = new Date(),
  ): Promise<BoardCard[]> {
    return this.change(() => {
      const draft = this.data.draft;
      if (!draft) throw new BoardError(404, 'Pas de découpage proposé');
      if (!Array.isArray(input.cards)) throw new BoardError(400, 'Liste de cartes attendue');
      const kept = (input.cards as Record<string, unknown>[]).map((k) => {
        const card = draft.cards.find((c) => c.id === k?.id);
        if (!card) throw new BoardError(404, `Carte proposée introuvable : ${String(k?.id)}`);
        const title =
          k.title === undefined ? card.title : text(k.title, 'Titre', TITLE_LIMIT, true)!;
        return {
          ...card,
          title,
          inSprint: k.inSprint === undefined ? card.inSprint : k.inSprint === true,
        };
      });
      const sprintInput = sprintOf(input.sprint ?? draft.sprint);
      let sprint: Sprint | undefined;
      if (sprintInput && kept.some((c) => c.inSprint)) {
        if (this.data.sprints.some((s) => !s.closedAt)) {
          throw new BoardError(
            409,
            'Un sprint est déjà en cours : clos-le d’abord, ou décoche le sprint',
          );
        }
        const ends = new Date(today.getTime() + sprintInput.days * 86_400_000);
        sprint = {
          id: this.newId('s'),
          goal: sprintInput.goal,
          ends: ends.toISOString().slice(0, 10),
        };
        this.data.sprints.push(sprint);
      }
      const now = Date.now();
      const created = kept.map((c): BoardCard => {
        const column: BoardColumn = sprint && c.inSprint ? 'todo' : 'backlog';
        const card: BoardCard = {
          id: this.newId('c'),
          title: c.title,
          criteria: criteriaOf(c.criteria),
          priority: 'normale',
          column,
          rank: this.nextRank(column),
          agents: [],
          createdAt: now,
          updatedAt: now,
          ...(c.description || c.adr
            ? {
                description: [c.description, c.adr ? `ADR : ${c.adr}` : '']
                  .filter(Boolean)
                  .join('\n\n'),
              }
            : {}),
          ...(c.team ? { team: c.team } : {}),
          ...(c.difficulty ? { difficulty: c.difficulty } : {}),
          ...(sprint && c.inSprint ? { sprint: sprint.id } : {}),
          ...(c.director ? { director: c.director } : {}),
        };
        this.data.cards.push(card);
        return card;
      });
      this.data.draft = undefined;
      return created;
    });
  }

  /** The person drops the draft: nothing goes on the board. */
  dropDraft(): Promise<void> {
    return this.change(() => {
      if (!this.data.draft) throw new BoardError(404, 'Pas de découpage proposé');
      this.data.draft = undefined;
    });
  }

  /** The review of the sprint was asked of the directeur (ADR-0058): once per sprint. */
  reviewAsked(id: string): Promise<void> {
    return this.change(() => {
      const sprint = this.data.sprints.find((s) => s.id === id);
      if (sprint) sprint.reviewAskedAt = Date.now();
    });
  }

  /** Closes a sprint; its unfinished cards leave it and stay in their column. */
  closeSprint(id: string): Promise<Sprint> {
    return this.change(() => {
      const sprint = this.data.sprints.find((s) => s.id === id && !s.closedAt);
      if (!sprint) throw new BoardError(404, 'Sprint introuvable ou déjà clos');
      sprint.closedAt = Date.now();
      for (const card of this.data.cards) {
        if (card.sprint === id && card.column !== 'done') card.sprint = undefined;
      }
      return sprint;
    });
  }

  private apply(
    card: BoardCard,
    input: CardInput,
    keys: ('description' | 'team' | 'difficulty' | 'sprint')[],
  ): void {
    for (const key of keys) {
      const value = input[key];
      if (value === undefined) continue;
      const empty = value === null || value === '';
      if (key === 'description') {
        card.description = empty ? undefined : text(value, 'Description', DESCRIPTION_LIMIT);
      } else if (key === 'team') {
        card.team = empty ? undefined : text(value, 'Équipe', 60);
      } else if (key === 'difficulty') {
        card.difficulty = empty ? undefined : difficultyOf(value);
      } else {
        if (!empty && !this.data.sprints.some((s) => s.id === value && !s.closedAt)) {
          throw new BoardError(400, 'Sprint introuvable ou clos');
        }
        card.sprint = empty ? undefined : (value as string);
      }
    }
  }

  private require(id: string): BoardCard {
    const card = this.data.cards.find((c) => c.id === id);
    if (!card) throw new BoardError(404, 'Carte introuvable');
    return card;
  }

  private nextRank(column: BoardColumn): number {
    return this.data.cards.filter((c) => c.column === column).length;
  }

  private newId(prefix: string): string {
    const taken = new Set([
      ...this.data.cards.map((c) => c.id),
      ...this.data.abandoned.map((c) => c.id),
      ...this.data.sprints.map((s) => s.id),
    ]);
    for (;;) {
      const id = `${prefix}${randomBytes(3).toString('hex')}`;
      if (!taken.has(id)) return id;
    }
  }

  /** One change at a time, saved before the next: two requests never lose each other's work. */
  private change<T>(edit: () => T): Promise<T> {
    const run = this.queue.then(async () => {
      await this.load();
      const before = JSON.stringify(this.data);
      try {
        const result = edit();
        await this.save();
        this.onChange(this.snapshot());
        return structuredClone(result);
      } catch (err) {
        this.data = JSON.parse(before) as Stored;
        throw err;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Stored>;
      this.data = {
        // « En revue » before ADR-0058 is « À valider » now.
        cards: (Array.isArray(raw.cards) ? raw.cards : []).map((c) =>
          (c.column as string) === 'review' ? { ...c, column: 'validation' } : c,
        ),
        sprints: Array.isArray(raw.sprints) ? raw.sprints : [],
        abandoned: Array.isArray(raw.abandoned) ? raw.abandoned : [],
        ...(raw.draft ? { draft: raw.draft } : {}),
      };
    } catch {
      // No board yet: an empty one.
    }
    this.loaded = true;
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    await fs.writeFile(temp, JSON.stringify(this.data, null, 2));
    await fs.rename(temp, this.file);
  }

  private snapshot(): BoardState {
    const order = (c: BoardCard) => BOARD_COLUMNS.indexOf(c.column) * 1e6 + c.rank;
    return structuredClone({
      cards: [...this.data.cards].sort((a, b) => order(a) - order(b)),
      sprints: this.data.sprints,
      ...(this.data.draft ? { draft: this.data.draft } : {}),
    });
  }
}

/** Why a card may not go to « Terminé » yet, or nothing when it may. */
export function doneBlocker(card: BoardCard): string | undefined {
  if (!card.mergedAt) {
    return 'Une carte n’arrive dans Terminé qu’après la fusion de son travail, build vert';
  }
  const open = card.criteria.filter((c) => !c.checked).length;
  if (open > 0) return `${open} critère${open > 1 ? 's' : ''} d’acceptation à cocher d’abord`;
  return undefined;
}

/** A sprint as proposed: its goal and how many days it lasts (1 to 30). */
function sprintOf(value: unknown): { goal: string; days: number } | undefined {
  if (value === undefined || value === null) return undefined;
  const s = value as Record<string, unknown>;
  const goal = text(s.goal, 'Objectif du sprint', GOAL_LIMIT, true)!;
  const days = Number(s.days ?? 14);
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    throw new BoardError(400, 'Durée du sprint : de 1 à 30 jours');
  }
  return { goal, days };
}

function text(value: unknown, what: string, limit: number, required = false): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new BoardError(400, `${what} manquant`);
    return undefined;
  }
  if (typeof value !== 'string') throw new BoardError(400, `${what} invalide`);
  const clean = value.trim();
  if (required && !clean) throw new BoardError(400, `${what} manquant`);
  if (clean.length > limit) throw new BoardError(400, `${what} trop long : ${limit} au plus`);
  return clean || undefined;
}

function columnOf(value: unknown): BoardColumn {
  // « En revue » before ADR-0058: the person's validation now.
  if (value === 'review') return 'validation';
  if (!BOARD_COLUMNS.includes(value as BoardColumn)) {
    throw new BoardError(400, `Colonne inconnue : ${BOARD_COLUMNS.join(', ')}`);
  }
  return value as BoardColumn;
}

function priorityOf(value: unknown): CardPriority {
  if (!PRIORITIES.includes(value as CardPriority)) {
    throw new BoardError(400, 'Priorité invalide : haute, normale ou basse');
  }
  return value as CardPriority;
}

function difficultyOf(value: unknown): Difficulty {
  const level = Number(value);
  if (!Number.isInteger(level) || level < 1 || level > 4) {
    throw new BoardError(400, 'Difficulté invalide : de 1 à 4');
  }
  return level as Difficulty;
}

/**
 * The criteria of a card from a list of texts (or of `{ text }`). A criterion whose text stays
 * keeps its id and its check.
 */
function criteriaOf(value: unknown, before: Criterion[] = []): Criterion[] {
  if (!Array.isArray(value)) throw new BoardError(400, 'Critères invalides : une liste');
  if (value.length > CRITERIA_LIMIT) {
    throw new BoardError(400, `${CRITERIA_LIMIT} critères au plus`);
  }
  const used = new Set<string>();
  return value.map((item, i) => {
    const object = typeof item === 'object' && item !== null;
    const raw = object ? (item as { text?: unknown }).text : item;
    const clean = text(raw, `Critère ${i + 1}`, CRITERION_LIMIT, true)!;
    const kept = before.find((c) => c.text === clean && !used.has(c.id));
    let criterion: Criterion;
    if (kept) {
      used.add(kept.id);
      criterion = { ...kept };
    } else {
      let id = `k${i + 1}`;
      for (let n = i + 2; before.some((c) => c.id === id) || used.has(id); n++) id = `k${n}`;
      used.add(id);
      criterion = { id, text: clean, checked: false };
    }
    // A plain text keeps the check it carried; `{ text, verification }` sets it, null removes it.
    if (object && 'verification' in item) {
      const check = verificationOf((item as { verification?: unknown }).verification);
      if (check) criterion.verification = check;
      else delete criterion.verification;
    }
    return criterion;
  });
}

/** The id of a declared check (`tests-java`), or nothing. */
function verificationOf(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !/^[a-z0-9-]{1,60}$/.test(value)) {
    throw new BoardError(400, 'Vérification invalide');
  }
  return value;
}
