/**
 * The whiteboard of ideas (ADR-0059): post-its laid freely before any project exists, grouped
 * into ideas that the person then has studied and decides on. Kept in `idees.json` in
 * Polyagent's data folder, one board for the whole instance.
 */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  NOTE_COLORS,
  STUDY_PARTS,
  TRACKING,
  type IdeaBoard,
  type IdeaNote,
  type IdeaPlan,
  type NoteColor,
  type StudyPart,
  type Tracking,
  type WhiteboardIdea,
} from '@multi-ide/shared';

/** A request the board refuses: the message is for the person. */
export class IdeaError extends Error {
  constructor(
    readonly status: 400 | 404,
    message: string,
  ) {
    super(message);
  }
}

const TEXT_LIMIT = 2_000;
const TITLE_LIMIT = 120;
const NOTE_LIMIT = 500;
/** One part of a study, at most. */
const STUDY_LIMIT = 20_000;
/** The size of the board, in pixels: a post-it stays inside it. */
export const BOARD_SIZE = { width: 3000, height: 2000 };

function text(value: unknown, what: string, limit: number, required = false): string | undefined {
  if (value === undefined || value === null) {
    if (required) throw new IdeaError(400, `${what} manquant`);
    return undefined;
  }
  if (typeof value !== 'string') throw new IdeaError(400, `${what} invalide`);
  const clean = value.trim();
  if (required && !clean) throw new IdeaError(400, `${what} manquant`);
  if (clean.length > limit) throw new IdeaError(400, `${what} : ${limit} caractères au plus`);
  return clean;
}

function coordinate(value: unknown, max: number): number | undefined {
  if (value === undefined || value === null) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new IdeaError(400, 'Position invalide');
  return Math.round(Math.max(0, Math.min(n, max)));
}

function colorOf(value: unknown): NoteColor | undefined {
  if (value === undefined || value === null) return undefined;
  if (!NOTE_COLORS.includes(value as NoteColor)) {
    throw new IdeaError(400, `Couleur : ${NOTE_COLORS.join(', ')}`);
  }
  return value as NoteColor;
}

/** The choices of the wizard (ADR-0077): their shape only, checked for good at the creation. */
function planOf(value: unknown): IdeaPlan | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') throw new IdeaError(400, 'Choix du projet invalides');
  const input = value as Record<string, unknown>;
  if (!TRACKING.includes(input.tracking as Tracking)) throw new IdeaError(400, 'Suivi invalide');
  const folder = text(input.folder, 'Dossier', 500, false);
  const jira = text(input.jira, 'Projet Jira', 50, false);
  return {
    name: text(input.name, 'Nom', 100, true)!,
    template: input.template === 'web' ? 'web' : 'vide',
    tracking: input.tracking as Tracking,
    ...(folder ? { folder } : {}),
    ...(jira ? { jira } : {}),
  };
}

export class Ideas {
  private data: IdeaBoard = { notes: [], ideas: [] };
  private loaded?: Promise<void>;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly onChange: (board: IdeaBoard) => void = () => {},
  ) {}

  static fileIn(dataDir: string): string {
    return path.join(dataDir, 'idees.json');
  }

  async board(): Promise<IdeaBoard> {
    await this.load();
    return structuredClone(this.data);
  }

  /** A post-it; without a place, near the others. `idea` is the id of an idea, or its title. */
  addNote(input: {
    text?: unknown;
    x?: unknown;
    y?: unknown;
    color?: unknown;
    idea?: unknown;
    author?: unknown;
  }): Promise<IdeaNote> {
    return this.change(() => {
      if (this.data.notes.length >= NOTE_LIMIT) {
        throw new IdeaError(400, `${NOTE_LIMIT} post-its au plus`);
      }
      const idea = this.ideaOf(input.idea, true);
      const placed = this.data.notes.filter((n) => !idea || n.idea === idea.id);
      const last = placed.at(-1);
      const note: IdeaNote = {
        id: this.newId('n'),
        text: text(input.text, 'Texte', TEXT_LIMIT, true)!,
        x: coordinate(input.x, BOARD_SIZE.width - 200) ?? (last ? last.x + 30 : 40),
        y: coordinate(input.y, BOARD_SIZE.height - 150) ?? (last ? last.y + 30 : 40),
        color: colorOf(input.color) ?? 'jaune',
        at: Date.now(),
        ...(idea ? { idea: idea.id } : {}),
        ...(input.author === 'directeur' ? { author: 'directeur' as const } : {}),
      };
      this.data.notes.push(note);
      return note;
    });
  }

  /** Changes a post-it: its text, place, color, idea (null: none). */
  updateNote(
    id: string,
    input: { text?: unknown; x?: unknown; y?: unknown; color?: unknown; idea?: unknown },
  ): Promise<IdeaNote> {
    return this.change(() => {
      const note = this.data.notes.find((n) => n.id === id);
      if (!note) throw new IdeaError(404, 'Post-it introuvable');
      if (input.text !== undefined) note.text = text(input.text, 'Texte', TEXT_LIMIT, true)!;
      const x = coordinate(input.x, BOARD_SIZE.width - 200);
      const y = coordinate(input.y, BOARD_SIZE.height - 150);
      if (x !== undefined) note.x = x;
      if (y !== undefined) note.y = y;
      const color = colorOf(input.color);
      if (color) note.color = color;
      if (input.idea === null || input.idea === '') delete note.idea;
      else if (input.idea !== undefined) note.idea = this.ideaOf(input.idea, false)!.id;
      return note;
    });
  }

  /** The person takes a post-it off the board. */
  removeNote(id: string): Promise<void> {
    return this.change(() => {
      if (!this.data.notes.some((n) => n.id === id))
        throw new IdeaError(404, 'Post-it introuvable');
      this.data.notes = this.data.notes.filter((n) => n.id !== id);
    });
  }

  addIdea(input: { title?: unknown }): Promise<WhiteboardIdea> {
    return this.change(() => this.createIdea(text(input.title, 'Titre', TITLE_LIMIT, true)!));
  }

  updateIdea(id: string, input: { title?: unknown }): Promise<WhiteboardIdea> {
    return this.change(() => {
      const idea = this.data.ideas.find((i) => i.id === id);
      if (!idea) throw new IdeaError(404, 'Idée introuvable');
      if (input.title !== undefined) idea.title = text(input.title, 'Titre', TITLE_LIMIT, true)!;
      return idea;
    });
  }

  /**
   * Asks for the study of an idea (ADR-0059, part 2): the parts every study has, and the
   * innovation one when asked. A new study replaces the previous one; the choices of the project
   * to come stay when none are given (ADR-0077).
   */
  askStudy(id: string, innovation: boolean, choices?: unknown): Promise<WhiteboardIdea> {
    return this.change(() => {
      const idea = this.require(id);
      const plan = planOf(choices);
      if (plan) idea.plan = plan;
      const parts = STUDY_PARTS.filter((p) => p !== 'innovation' || innovation);
      idea.study = { askedAt: Date.now(), parts, written: {} };
      idea.status = 'etude';
      return idea;
    });
  }

  /** One part of the study written by its agent; the idea is studied once all are. */
  writeStudy(
    id: string,
    part: unknown,
    input: { text?: unknown; by: string; teams?: string[] },
  ): Promise<WhiteboardIdea> {
    return this.change(() => {
      const idea = this.require(id);
      if (!idea.study) throw new IdeaError(400, `Pas d’étude demandée pour « ${idea.title} »`);
      if (!idea.study.parts.includes(part as StudyPart)) {
        throw new IdeaError(400, `Partie : ${idea.study.parts.join(', ')}`);
      }
      idea.study.written[part as StudyPart] = {
        text: text(input.text, 'Texte', STUDY_LIMIT, true)!,
        by: input.by,
        at: Date.now(),
      };
      // The chef's part says who is needed (ADR-0079); written again without, the last word stays.
      if (part === 'chef' && input.teams?.length) idea.study.teams = input.teams;
      if (idea.study.parts.every((p) => idea.study!.written[p])) idea.status = 'etudiee';
      return idea;
    });
  }

  /** The person's decision (ADR-0059, part 3), with the project opened for a POC or a launch. */
  decide(
    id: string,
    status: 'plus-tard' | 'refusee' | 'poc' | 'lancee',
    project?: { id: string; name: string; path: string },
  ): Promise<WhiteboardIdea> {
    return this.change(() => {
      const idea = this.require(id);
      idea.status = status;
      idea.decision = { at: Date.now(), ...(project ? { project } : {}) };
      // A launched or refused idea goes with the old ones (ADR-0064), its post-its too.
      if (status === 'lancee' || status === 'refusee') this.putAway([idea.id]);
      return idea;
    });
  }

  /**
   * A new board (ADR-0064): every idea and post-it on it put away with the old ideas, kept with
   * their study. Nothing is deleted.
   */
  archiveAll(): Promise<IdeaBoard> {
    return this.change(() => {
      const now = Date.now();
      for (const idea of this.data.ideas) idea.archivedAt ??= now;
      for (const note of this.data.notes) note.archivedAt ??= now;
      return this.data;
    });
  }

  /** An old idea back on the board, with its post-its. */
  restore(id: string): Promise<WhiteboardIdea> {
    return this.change(() => {
      const idea = this.require(id);
      delete idea.archivedAt;
      for (const note of this.data.notes) if (note.idea === id) delete note.archivedAt;
      return idea;
    });
  }

  private putAway(ids: string[]): void {
    const now = Date.now();
    for (const idea of this.data.ideas) if (ids.includes(idea.id)) idea.archivedAt ??= now;
    for (const note of this.data.notes) {
      if (note.idea && ids.includes(note.idea)) note.archivedAt ??= now;
    }
  }

  /** An idea, for a decision about it. */
  async idea(id: string): Promise<WhiteboardIdea> {
    await this.load();
    return structuredClone(this.require(id));
  }

  private require(id: string): WhiteboardIdea {
    const idea = this.data.ideas.find((i) => i.id === id);
    if (!idea) throw new IdeaError(404, 'Idée introuvable');
    return idea;
  }

  /** Removes an idea; its post-its stay on the board, loose. */
  removeIdea(id: string): Promise<void> {
    return this.change(() => {
      if (!this.data.ideas.some((i) => i.id === id)) throw new IdeaError(404, 'Idée introuvable');
      this.data.ideas = this.data.ideas.filter((i) => i.id !== id);
      for (const note of this.data.notes) if (note.idea === id) delete note.idea;
    });
  }

  /** An idea by id or title; with `create`, a new one for an unknown title. */
  private ideaOf(value: unknown, create: boolean): WhiteboardIdea | undefined {
    if (value === undefined || value === null || value === '') return undefined;
    const key = text(value, 'Idée', TITLE_LIMIT, true)!;
    const found =
      this.data.ideas.find((i) => i.id === key) ??
      this.data.ideas.find((i) => i.title.toLowerCase() === key.toLowerCase());
    if (found) return found;
    if (!create) throw new IdeaError(404, `Idée introuvable : ${key}`);
    return this.createIdea(key);
  }

  private createIdea(title: string): WhiteboardIdea {
    const idea: WhiteboardIdea = {
      id: this.newId('i'),
      title,
      status: 'brouillon',
      at: Date.now(),
    };
    this.data.ideas.push(idea);
    return idea;
  }

  private newId(prefix: string): string {
    return `${prefix}${randomBytes(4).toString('hex')}`;
  }

  /** One change at a time, saved, then told; the board is restored when the change fails. */
  private change<T>(edit: () => T): Promise<T> {
    const run = this.queue.then(async () => {
      await this.load();
      const before = JSON.stringify(this.data);
      try {
        const result = edit();
        await this.save();
        this.onChange(structuredClone(this.data));
        return structuredClone(result);
      } catch (err) {
        this.data = JSON.parse(before) as IdeaBoard;
        throw err;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  private load(): Promise<void> {
    this.loaded ??= fs.readFile(this.file, 'utf8').then(
      (raw) => {
        const data = JSON.parse(raw) as Partial<IdeaBoard>;
        this.data = {
          notes: Array.isArray(data.notes) ? data.notes : [],
          ideas: Array.isArray(data.ideas) ? data.ideas : [],
        };
      },
      () => undefined,
    );
    return this.loaded;
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    await fs.writeFile(temp, `${JSON.stringify(this.data, null, 2)}\n`);
    await fs.rename(temp, this.file);
  }
}
