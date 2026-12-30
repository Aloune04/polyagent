/**
 * What the directeur writes to Jira (ADR-0057, part 2): a project, a ticket created or changed, a
 * sprint. Each write waits for the person's « oui » in Polyagent, unless she turned on automatic
 * writes for the project concerned; creating a Jira project always waits. Never a deletion: there
 * is no such write. Kept in `jira-ecritures.json` in Polyagent's data folder, so a restart loses
 * none.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { JiraWriteRequest, PendingJiraWrite } from '@multi-ide/shared';
import { JiraClient, JiraError, type JiraAccess } from './jira.js';

const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/;
const ISSUE_KEY = /^[A-Z][A-Z0-9_]{0,49}-\d{1,9}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Writes kept waiting at most: the oldest go first. */
const PENDING_LIMIT = 100;

function text(value: unknown, name: string, max: number, required = false): string | undefined {
  if (value === undefined || value === null || value === '') {
    if (required) throw new JiraError(400, `Il manque ${name}`);
    return undefined;
  }
  const s = String(value).trim();
  if (required && !s) throw new JiraError(400, `Il manque ${name}`);
  if (s.length > max) throw new JiraError(400, `${name} : ${max} caractères au plus`);
  return s || undefined;
}

function projectKey(value: unknown): string {
  const key = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!PROJECT_KEY.test(key)) {
    throw new JiraError(
      400,
      `Clé de projet Jira invalide : ${key || '(vide)'} (2 à 10 lettres ou chiffres)`,
    );
  }
  return key;
}

function issueKey(value: unknown): string {
  const key = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!ISSUE_KEY.test(key)) throw new JiraError(400, `Clé de ticket Jira invalide : ${key}`);
  return key;
}

function list(value: unknown, name: string, max: number, each: number): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) throw new JiraError(400, `${name} : une liste attendue`);
  if (value.length > max) throw new JiraError(400, `${name} : ${max} au plus`);
  return value.map((v) => text(v, name, each, true)!);
}

function day(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const s = String(value).trim();
  if (!DAY.test(s) || Number.isNaN(Date.parse(s))) {
    throw new JiraError(400, `${name} : une date AAAA-MM-JJ`);
  }
  return s;
}

/** A write as asked, checked and reduced to what Jira will receive. */
export function checkWrite(raw: unknown): JiraWriteRequest {
  const input = (raw ?? {}) as Record<string, unknown>;
  if (input.kind === 'projet') {
    const template = input.template ?? 'scrum';
    if (template !== 'scrum' && template !== 'kanban') {
      throw new JiraError(400, 'Modèle : scrum ou kanban');
    }
    return {
      kind: 'projet',
      key: projectKey(input.key),
      name: text(input.name, 'le nom du projet', 80, true)!,
      template,
    };
  }
  if (input.kind === 'ticket') {
    const key = input.key ? issueKey(input.key) : undefined;
    const write: JiraWriteRequest = {
      kind: 'ticket',
      project: key ? key.split('-')[0] : projectKey(input.project),
      ...(key ? { key } : {}),
    };
    const title = text(input.title, 'le titre', 255, !key);
    const description = text(input.description, 'la description', 20_000);
    const criteria = list(input.criteria, 'les critères', 30, 500);
    const priority = text(input.priority, 'la priorité', 40);
    const labels = list(input.labels, 'les étiquettes', 10, 50);
    if (labels?.some((l) => /\s/.test(l))) {
      throw new JiraError(400, 'Une étiquette Jira ne contient pas d’espace');
    }
    Object.assign(write, {
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
      ...(criteria ? { criteria } : {}),
      ...(priority ? { priority } : {}),
      ...(labels ? { labels } : {}),
    });
    if (key && Object.keys(write).length === 3) {
      throw new JiraError(400, `Rien à changer sur ${key}`);
    }
    return write;
  }
  if (input.kind === 'sprint') {
    const start = day(input.start, 'le début');
    const end = day(input.end, 'la fin');
    if (start && end && end < start)
      throw new JiraError(400, 'La fin du sprint est avant son début');
    const goal = text(input.goal, 'l’objectif', 500);
    return {
      kind: 'sprint',
      project: projectKey(input.project),
      name: text(input.name, 'le nom du sprint', 80, true)!,
      ...(goal ? { goal } : {}),
      ...(start ? { start } : {}),
      ...(end ? { end } : {}),
      issues: (list(input.issues, 'les tickets', 50, 60) ?? []).map(issueKey),
    };
  }
  throw new JiraError(400, 'Écriture inconnue : projet, ticket ou sprint');
}

/** The write in one sentence, as the person reads it before saying « oui ». */
export function describeWrite(write: JiraWriteRequest): string {
  if (write.kind === 'projet') {
    return `Créer le projet Jira ${write.key} « ${write.name} » (${write.template === 'kanban' ? 'Kanban' : 'Scrum'})`;
  }
  if (write.kind === 'ticket') {
    const parts = [
      write.title && `titre « ${write.title} »`,
      write.description && 'description',
      write.criteria && `${write.criteria.length} critère(s)`,
      write.priority && `priorité ${write.priority}`,
      write.labels && `étiquettes ${write.labels.join(', ')}`,
    ].filter(Boolean);
    return write.key
      ? `Modifier ${write.key} : ${parts.join(', ')}`
      : `Créer un ticket dans ${write.project} : ${parts.join(', ')}`;
  }
  const dates = write.start || write.end ? ` du ${write.start ?? '?'} au ${write.end ?? '?'}` : '';
  return `Créer le sprint « ${write.name} » dans ${write.project}${dates}${write.goal ? `, objectif : ${write.goal}` : ''}, avec ${write.issues.length} ticket(s)${write.issues.length ? ` (${write.issues.join(', ')})` : ''}`;
}

/** Writes to Jira; the sentence that says what was done. */
export async function runWrite(client: JiraClient, write: JiraWriteRequest): Promise<string> {
  if (write.kind === 'projet') {
    const created = await client.createProject(write);
    return `Projet Jira ${created.key} créé`;
  }
  if (write.kind === 'ticket') {
    const key = await client.saveIssue(write);
    return write.key ? `${key} modifié` : `Ticket ${key} créé`;
  }
  const sprint = await client.createSprint(write);
  return `Sprint « ${sprint.name} » créé dans ${write.project}${write.issues.length ? ` avec ${write.issues.length} ticket(s)` : ''}`;
}

export class JiraWrites {
  private pending: PendingJiraWrite[] = [];
  private loaded?: Promise<void>;

  constructor(
    private readonly file: string,
    private readonly access: () => JiraAccess | undefined,
    private readonly client: (access: JiraAccess) => JiraClient = (a) => new JiraClient(a),
  ) {}

  static fileIn(dataDir: string): string {
    return path.join(dataDir, 'jira-ecritures.json');
  }

  async list(): Promise<PendingJiraWrite[]> {
    await this.load();
    return [...this.pending];
  }

  /**
   * A write asked by the directeur: done at once with `auto` (never for a project), else kept
   * for the person. Checked before either, so a bad request never waits.
   */
  async ask(
    raw: unknown,
    options: { auto: boolean; from?: string },
  ): Promise<{ done: string } | { waiting: PendingJiraWrite }> {
    await this.load();
    const write = checkWrite(raw);
    if (!this.access()) throw new JiraError(400, 'Pas d’accès à Jira : Réglages > Jira');
    if (options.auto && write.kind !== 'projet') return { done: await this.run(write) };
    const waiting: PendingJiraWrite = {
      id: randomUUID().slice(0, 8),
      at: Date.now(),
      write,
      summary: describeWrite(write),
      ...(options.from ? { from: options.from } : {}),
    };
    this.pending = [...this.pending, waiting].slice(-PENDING_LIMIT);
    await this.save();
    return { waiting };
  }

  /** The person says « oui »: written, then dropped from the list. Kept when Jira refuses. */
  async confirm(id: string): Promise<{ write: PendingJiraWrite; done: string }> {
    const write = await this.take(id);
    const done = await this.run(write.write);
    this.pending = this.pending.filter((w) => w.id !== id);
    await this.save();
    return { write, done };
  }

  /** The person says « non »: nothing is written. */
  async refuse(id: string): Promise<PendingJiraWrite> {
    const write = await this.take(id);
    this.pending = this.pending.filter((w) => w.id !== id);
    await this.save();
    return write;
  }

  private async take(id: string): Promise<PendingJiraWrite> {
    await this.load();
    const write = this.pending.find((w) => w.id === id);
    if (!write) throw new JiraError(404, 'Écriture introuvable : déjà faite ou refusée');
    return write;
  }

  private async run(write: JiraWriteRequest): Promise<string> {
    const access = this.access();
    if (!access) throw new JiraError(400, 'Pas d’accès à Jira : Réglages > Jira');
    return runWrite(this.client(access), write);
  }

  private load(): Promise<void> {
    this.loaded ??= fs.readFile(this.file, 'utf8').then(
      (raw) => {
        const data = JSON.parse(raw) as { pending?: PendingJiraWrite[] };
        this.pending = Array.isArray(data.pending) ? data.pending : [];
      },
      () => {
        this.pending = [];
      },
    );
    return this.loaded;
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, `${JSON.stringify({ pending: this.pending }, null, 2)}\n`);
  }
}
