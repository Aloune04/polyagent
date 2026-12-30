import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  BenchRun,
  BenchVerdict,
  CompetencesResponse,
  ReferenceTask,
  RoleInfo,
  RoleSheets,
  SheetProposal,
  SheetResponse,
  SheetVersion,
} from '@multi-ide/shared';
import { HttpError } from './agents.js';
import { builtInRoles, builtInText, parseRole } from './roles.js';

/** A role file longer than this is refused: a sheet is a page, not a book. */
const MAX_SHEET = 30_000;
/** Versions of one role waiting for the person: past this, the next ones are refused. */
const MAX_WAITING = 10;
/** Reference tasks of a role: each one costs two agents per bench. */
export const MAX_TASKS = 3;
const VERDICTS: BenchVerdict[] = ['meilleure', 'egale', 'moins-bonne'];

interface Entry extends SheetVersion {
  role: string;
  /** The version that was active when this one was applied: where « revenir » goes back to. */
  replaced?: number;
}

interface Journal {
  versions: Entry[];
}

/**
 * The versions of the role sheets of Polyagent (ADR-0025). The responsable des compétences
 * proposes a new version of a sheet; nothing changes until the person applies it on the
 * Compétences page, and one click brings back the version before. Every version stays, with
 * why it was made and who decided.
 *
 * In `<dir>/fiches/<role>/<n>.md` every version, in `<dir>/journal.json` their story, in
 * `<dir>/actives/<role>.md` the version in use, which `loadRoles` reads over Polyagent's own
 * (a project's `.polyagent/roles/` still wins). Version 0 is the sheet shipped with Polyagent.
 */
export class Competences {
  /** Writes one after the other: two answers never interleave. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(readonly dir: string) {}

  /** The folder `loadRoles` reads the versions in use from. */
  get activeDir(): string {
    return path.join(this.dir, 'actives');
  }

  async list(): Promise<CompetencesResponse> {
    const journal = await this.journal();
    const roles: RoleSheets[] = (await builtInRoles()).map((role) => {
      const versions = journal.versions
        .filter((v) => v.role === role.id)
        .sort((a, b) => b.version - a.version)
        .map(publicVersion);
      const active = versions.find((v) => v.status === 'active')?.version ?? 0;
      versions.push(shippedVersion(active));
      return { role: role.id, name: role.name, active, versions };
    });
    roles.sort((a, b) => Number(b.versions.length > 1) - Number(a.versions.length > 1));
    const waiting = journal.versions.filter((v) => v.status === 'proposee').length;
    return { roles, waiting };
  }

  /** A version's text, with what it changes from the version in use. */
  async sheet(role: string, version: number): Promise<SheetResponse> {
    const journal = await this.journal();
    await this.requireRole(role);
    const text = await this.text(role, version, journal);
    const active = this.activeOf(role, journal);
    const entry =
      version === 0 ? shippedVersion(active) : publicVersion(this.entry(role, version, journal));
    const diff =
      version === active
        ? ''
        : unifiedDiff(
            await this.text(role, active, journal),
            text,
            `version ${active} (en usage)`,
            `version ${version}`,
          );
    return { role, version, entry, text, diff };
  }

  /** A new version of a sheet, waiting for the person. */
  propose(proposal: SheetProposal, author: string): Promise<SheetVersion> {
    return this.locked(async () => {
      const role = String(proposal.role ?? '');
      const text =
        String(proposal.text ?? '')
          .replace(/\r\n/g, '\n')
          .trim() + '\n';
      const reason = String(proposal.reason ?? '').trim();
      const shipped = await this.requireRole(role);
      if (!reason)
        throw new HttpError(400, 'Dis pourquoi cette version : problème vu, effet attendu');
      if (text.length > MAX_SHEET) {
        throw new HttpError(400, `Fiche trop longue (${MAX_SHEET} caractères au plus)`);
      }
      const parsed = parseRole(role, text, 'polyagent');
      if (!/^---\n[\s\S]*?\n---\n/.test(text) || !parsed.instructions) {
        throw new HttpError(400, 'Fiche attendue : un en-tête entre `---`, puis les consignes');
      }
      // What a role may do with Polyagent's tools stays as shipped: a sheet makes a role better
      // at its job, never more powerful.
      if (parsed.tools !== shipped.tools) {
        throw new HttpError(
          400,
          'Une nouvelle version ne change pas les outils du rôle (`outils`)',
        );
      }
      const journal = await this.journal();
      const current = await this.text(role, this.activeOf(role, journal), journal);
      if (current.trim() === text.trim()) {
        throw new HttpError(400, 'Cette version est identique à celle en usage');
      }
      const mine = journal.versions.filter((v) => v.role === role);
      if (mine.filter((v) => v.status === 'proposee').length >= MAX_WAITING) {
        throw new HttpError(409, `Déjà ${MAX_WAITING} versions de ${role} en attente de réponse`);
      }
      const entry: Entry = {
        role,
        version: Math.max(0, ...mine.map((v) => v.version)) + 1,
        status: 'proposee',
        reason: reason.slice(0, 4000),
        author: author.slice(0, 80),
        createdAt: Date.now(),
      };
      await fs.mkdir(path.join(this.dir, 'fiches', role), { recursive: true });
      await fs.writeFile(this.file(role, entry.version), text);
      journal.versions.push(entry);
      await this.save(journal);
      return publicVersion(entry);
    });
  }

  /**
   * The person applies a proposed version: new agents get it. Only once its bench found it at
   * least as good as the version in use, or when the person applies it without a bench.
   */
  apply(role: string, version: number, withoutBench = false): Promise<SheetVersion> {
    return this.locked(async () => {
      await this.requireRole(role);
      const journal = await this.journal();
      const entry = this.entry(role, version, journal);
      if (entry.status !== 'proposee') {
        throw new HttpError(409, `La version ${version} de ${role} n’est pas en attente`);
      }
      const verdict = entry.bench?.verdict;
      if (verdict === 'moins-bonne') {
        throw new HttpError(409, 'Le banc d’essai l’a trouvée moins bonne que celle en usage');
      }
      if (!verdict && !withoutBench) {
        throw new HttpError(
          409,
          'Pas encore de verdict du banc d’essai : attendez-le, ou appliquez-la sans essai',
        );
      }
      return this.activate(role, entry, journal);
    });
  }

  /** The reference tasks of a role, done again by each new version of its sheet. */
  async tasks(role: string): Promise<ReferenceTask[]> {
    await this.requireRole(role);
    try {
      const data = JSON.parse(await fs.readFile(this.tasksFile(role), 'utf8')) as {
        taches?: ReferenceTask[];
      };
      return Array.isArray(data.taches) ? data.taches : [];
    } catch {
      return [];
    }
  }

  setTasks(role: string, tasks: unknown): Promise<ReferenceTask[]> {
    return this.locked(async () => {
      await this.requireRole(role);
      if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > MAX_TASKS) {
        throw new HttpError(400, `De 1 à ${MAX_TASKS} tâches de référence`);
      }
      const clean = tasks.map((t: Partial<ReferenceTask> | null, i): ReferenceTask => {
        const title = String(t?.title ?? '').trim();
        const task = String(t?.task ?? '').trim();
        const criteria = String(t?.criteria ?? '').trim();
        if (!title || !task || !criteria) {
          throw new HttpError(400, `Tâche ${i + 1} : il faut un titre, la tâche et ses critères`);
        }
        return {
          title: title.slice(0, 120),
          task: task.slice(0, 3000),
          criteria: criteria.slice(0, 2000),
        };
      });
      await fs.mkdir(path.dirname(this.tasksFile(role)), { recursive: true });
      await fs.writeFile(this.tasksFile(role), JSON.stringify({ taches: clean }, null, 2));
      return clean;
    });
  }

  /**
   * What a bench of a proposed version needs: the sheet in use (A) and the proposed one (B),
   * read as roles, and the reference tasks.
   */
  async benchSheets(
    role: string,
    version: number,
  ): Promise<{ before: RoleInfo; beforeVersion: number; after: RoleInfo; tasks: ReferenceTask[] }> {
    const journal = await this.journal();
    await this.requireRole(role);
    const entry = this.entry(role, version, journal);
    if (entry.status !== 'proposee') {
      throw new HttpError(409, `La version ${version} de ${role} n’est pas en attente`);
    }
    const tasks = await this.tasks(role);
    if (tasks.length === 0) {
      throw new HttpError(409, `Pas de tâche de référence pour ${role} : écris-les d’abord`);
    }
    const beforeVersion = this.activeOf(role, journal);
    return {
      before: parseRole(role, await this.text(role, beforeVersion, journal), 'polyagent'),
      beforeVersion,
      after: parseRole(role, await this.text(role, version, journal), 'polyagent'),
      tasks,
    };
  }

  /** A bench started: its agents, in place of an earlier bench and its verdict. */
  recordRuns(role: string, version: number, runs: BenchRun[]): Promise<SheetVersion> {
    return this.locked(async () => {
      const journal = await this.journal();
      const entry = this.entry(role, version, journal);
      entry.bench = { runs };
      await this.save(journal);
      return publicVersion(entry);
    });
  }

  /** The comparison of the bench: B against A, task by task. */
  judge(
    role: string,
    version: number,
    verdict: string,
    details: string,
    by: string,
  ): Promise<SheetVersion> {
    return this.locked(async () => {
      const journal = await this.journal();
      const entry = this.entry(role, version, journal);
      if (entry.status !== 'proposee') {
        throw new HttpError(409, `La version ${version} de ${role} n’est pas en attente`);
      }
      if (!entry.bench?.runs.length) {
        throw new HttpError(409, 'Pas de banc d’essai lancé pour cette version');
      }
      if (!VERDICTS.includes(verdict as BenchVerdict)) {
        throw new HttpError(400, `Verdict attendu : ${VERDICTS.join(', ')}`);
      }
      const clean = String(details ?? '').trim();
      if (!clean) throw new HttpError(400, 'Dis, tâche par tâche, ce que A et B ont fait');
      entry.bench = {
        ...entry.bench,
        verdict: verdict as BenchVerdict,
        details: clean.slice(0, 6000),
        judgedAt: Date.now(),
        judgedBy: by.slice(0, 80),
      };
      await this.save(journal);
      return publicVersion(entry);
    });
  }

  /** Where the work of a bench's agents is kept once compared (their branches are removed). */
  resultsDir(role: string, version: number): string {
    return path.join(this.dir, 'banc', 'resultats', role, String(version));
  }

  /** The person refuses a proposed version; it stays in the story. */
  refuse(role: string, version: number): Promise<SheetVersion> {
    return this.locked(async () => {
      await this.requireRole(role);
      const journal = await this.journal();
      const entry = this.entry(role, version, journal);
      if (entry.status !== 'proposee') {
        throw new HttpError(409, `La version ${version} de ${role} n’est pas en attente`);
      }
      entry.status = 'refusee';
      entry.decidedAt = Date.now();
      await this.save(journal);
      return publicVersion(entry);
    });
  }

  /**
   * Goes back to an earlier version (0: Polyagent's), by default to the one in use before the
   * current one.
   */
  revert(role: string, version?: number): Promise<SheetVersion> {
    return this.locked(async () => {
      await this.requireRole(role);
      const journal = await this.journal();
      const active = journal.versions.find((v) => v.role === role && v.status === 'active');
      const target = version ?? active?.replaced ?? 0;
      if (target === (active?.version ?? 0)) {
        throw new HttpError(409, `La version ${target} de ${role} est déjà en usage`);
      }
      if (target === 0) {
        if (active) this.retire(active);
        await fs.rm(path.join(this.activeDir, `${role}.md`), { force: true });
        await this.save(journal);
        return shippedVersion(0);
      }
      const entry = this.entry(role, target, journal);
      if (entry.status !== 'retiree') {
        throw new HttpError(409, `On ne revient qu’à une version déjà utilisée`);
      }
      return this.activate(role, entry, journal);
    });
  }

  private async activate(role: string, entry: Entry, journal: Journal): Promise<SheetVersion> {
    const active = journal.versions.find((v) => v.role === role && v.status === 'active');
    if (active) this.retire(active);
    entry.replaced = active?.version ?? 0;
    entry.status = 'active';
    entry.decidedAt = Date.now();
    await fs.mkdir(this.activeDir, { recursive: true });
    await fs.copyFile(this.file(role, entry.version), path.join(this.activeDir, `${role}.md`));
    await this.save(journal);
    return publicVersion(entry);
  }

  private retire(entry: Entry): void {
    entry.status = 'retiree';
    entry.decidedAt = Date.now();
  }

  private activeOf(role: string, journal: Journal): number {
    return journal.versions.find((v) => v.role === role && v.status === 'active')?.version ?? 0;
  }

  private entry(role: string, version: number, journal: Journal): Entry {
    const entry = journal.versions.find((v) => v.role === role && v.version === version);
    if (!entry) throw new HttpError(404, `Pas de version ${version} pour ${role}`);
    return entry;
  }

  private async text(role: string, version: number, journal: Journal): Promise<string> {
    if (version === 0) return builtInText(role);
    this.entry(role, version, journal);
    return fs.readFile(this.file(role, version), 'utf8');
  }

  /** Only Polyagent's roles have versions: a project's own sheets live in its repository. */
  private async requireRole(role: string): Promise<RoleInfo> {
    const found = (await builtInRoles()).find((r) => r.id === role);
    if (!found) throw new HttpError(404, `Rôle inconnu : ${role}`);
    return found;
  }

  private tasksFile(role: string): string {
    return path.join(this.dir, 'banc', `${role}.json`);
  }

  private file(role: string, version: number): string {
    return path.join(this.dir, 'fiches', role, `${version}.md`);
  }

  private async journal(): Promise<Journal> {
    try {
      const data = JSON.parse(
        await fs.readFile(path.join(this.dir, 'journal.json'), 'utf8'),
      ) as Partial<Journal>;
      return { versions: Array.isArray(data.versions) ? data.versions : [] };
    } catch {
      return { versions: [] };
    }
  }

  private async save(journal: Journal): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true });
    const file = path.join(this.dir, 'journal.json');
    await fs.writeFile(`${file}.tmp`, JSON.stringify(journal, null, 2));
    await fs.rename(`${file}.tmp`, file);
  }

  private locked<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch(() => undefined);
    return run;
  }
}

/** A version as the page and the tools see it. */
function publicVersion(entry: Entry): SheetVersion {
  const { version, status, reason, author, createdAt, decidedAt, bench } = entry;
  return {
    version,
    status,
    reason,
    author,
    createdAt,
    ...(decidedAt ? { decidedAt } : {}),
    ...(bench ? { bench } : {}),
  };
}

/** Version 0: the sheet shipped with Polyagent. */
function shippedVersion(active: number): SheetVersion {
  return {
    version: 0,
    status: active === 0 ? 'active' : 'retiree',
    reason: 'Fiche livrée avec Polyagent',
    author: 'Polyagent',
    createdAt: 0,
  };
}

/**
 * A unified diff of two short texts, line by line, with 3 lines of context: enough for a role
 * sheet of a few hundred lines.
 */
export function unifiedDiff(before: string, after: string, from: string, to: string): string {
  const a = before.replace(/\n$/, '').split('\n');
  const b = after.replace(/\n$/, '').split('\n');
  // Longest common subsequence, from the end.
  const lcs = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const lines: { mark: ' ' | '-' | '+'; text: string; a: number; b: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ mark: ' ', text: a[i], a: i++, b: j++ });
    } else if (i < a.length && (j === b.length || lcs[i + 1][j] >= lcs[i][j + 1])) {
      // Removed lines before the added ones, as git shows them.
      lines.push({ mark: '-', text: a[i], a: i++, b: j });
    } else {
      lines.push({ mark: '+', text: b[j], a: i, b: j++ });
    }
  }
  const changed = lines.map((l, k) => (l.mark !== ' ' ? k : -1)).filter((k) => k >= 0);
  if (changed.length === 0) return '';
  const out = [`--- ${from}`, `+++ ${to}`];
  let k = 0;
  while (k < changed.length) {
    const start = Math.max(0, changed[k] - 3);
    let end = changed[k] + 3;
    while (k + 1 < changed.length && changed[k + 1] - 3 <= end + 1) end = changed[++k] + 3;
    k++;
    end = Math.min(lines.length - 1, end);
    const hunk = lines.slice(start, end + 1);
    const oldCount = hunk.filter((l) => l.mark !== '+').length;
    const newCount = hunk.filter((l) => l.mark !== '-').length;
    out.push(`@@ -${hunk[0].a + 1},${oldCount} +${hunk[0].b + 1},${newCount} @@`);
    for (const line of hunk) out.push(`${line.mark}${line.text}`);
  }
  return `${out.join('\n')}\n`;
}
