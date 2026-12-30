/**
 * The memory of a project (ADR-0068): Markdown notes any AI reads, kept in the project's state
 * folder (out of the repository: no branch rewrites it, no merge conflicts), and opened as is in
 * Obsidian. The agents add to it through the IDE (`noter`): none can erase or rewrite what the
 * others wrote. Polyagent itself adds each report and handoff to the author's notebook.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

/** What an agent may write: the whole project, its own notebook, a decision, a pitfall. */
export type MemoryKind = 'projet' | 'agent' | 'decision' | 'piege';

export const MEMORY_KINDS: readonly MemoryKind[] = ['projet', 'agent', 'decision', 'piege'];

/** Longest note an agent writes at once; the detail goes into a file of the repository. */
export const NOTE_LIMIT = 4000;
/** Longest file read back at once: the newest part, where the latest notes are. */
const READ_LIMIT = 30_000;

const FOLDERS: Record<'decision' | 'piege', string> = {
  decision: 'decisions',
  piege: 'pieges',
};

export class MemoryError extends Error {}

export interface MemoryNote {
  /** Agent that writes (its slug), or `polyagent`. */
  agent: string;
  kind: MemoryKind;
  /** Subject of a decision or a pitfall: names its file. */
  title?: string;
  text: string;
  /** The AI of the agent (`claude`, `codex`), kept with the note. */
  ai?: string;
}

/** `Numéro de pièce jamais redonné` → `numero-de-piece-jamais-redonne`. */
export function slugOf(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function stamp(date: Date): string {
  return date.toISOString().slice(0, 16).replace('T', ' ');
}

export class ProjectMemory {
  readonly dir: string;
  /** Writes to one file, one after the other: two notes never mix their lines. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(statePath: string) {
    this.dir = path.join(statePath, 'memoire');
  }

  /** Creates the folder and `projet.md`, the note every AI reads first. */
  async ensure(projectName: string): Promise<void> {
    await fs.mkdir(path.join(this.dir, 'agents'), { recursive: true });
    const file = path.join(this.dir, 'projet.md');
    await fs
      .writeFile(
        file,
        `# Mémoire du projet ${projectName}\n\n` +
          `Ce que toute IA doit savoir sur ce projet : objectif, décisions, pièges, commandes.\n` +
          `Écrite par les agents (outil \`noter\`) et par Polyagent. Notebooks des agents dans\n` +
          `[[agents/]], une note par décision dans [[decisions/]], par piège dans [[pieges/]].\n`,
        { flag: 'wx' },
      )
      .catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'EEXIST') throw err;
      });
  }

  /** Adds a note; answers the file it went to, relative to the memory folder. */
  async note(note: MemoryNote, now = new Date()): Promise<string> {
    const text = String(note.text ?? '').trim();
    if (!text) throw new MemoryError('Note vide');
    if (text.length > NOTE_LIMIT) {
      throw new MemoryError(
        `Note trop longue (${text.length} caractères, ${NOTE_LIMIT} au plus) : garde l'essentiel, le détail va dans un fichier du dépôt dont tu donnes le chemin.`,
      );
    }
    if (!MEMORY_KINDS.includes(note.kind)) {
      throw new MemoryError(`Type de note inconnu : ${note.kind} (projet, agent, decision, piege)`);
    }
    const agent = slugOf(note.agent) || 'polyagent';
    const by = `${note.agent}${note.ai ? `, ${note.ai}` : ''}`;
    let relative: string;
    let header = '';
    if (note.kind === 'projet') {
      relative = 'projet.md';
    } else if (note.kind === 'agent') {
      relative = `agents/${agent}.md`;
      header = `# Carnet de ${note.agent}\n\nCe qui est fait, en cours, à faire ; ses comptes rendus et passations.\n`;
    } else {
      const title = String(note.title ?? '').trim();
      const slug = slugOf(title);
      if (!slug) throw new MemoryError('Il faut un titre pour une décision ou un piège.');
      relative = `${FOLDERS[note.kind]}/${slug}.md`;
      header =
        `---\nagent: ${note.agent}\nia: ${note.ai ?? ''}\ndate: ${now.toISOString().slice(0, 10)}\n` +
        `statut: active\n---\n\n# ${title.replace(/\n/g, ' ')}\n\nVoir aussi [[projet]], [[agents/${agent}]].\n`;
    }
    const entry = `\n## ${stamp(now)} — ${by}\n\n${text}\n`;
    await this.append(relative, header, entry);
    return relative;
  }

  /**
   * What the memory holds when no file is named: every note with its first line; else the
   * file, its newest part when it is long.
   */
  async read(file?: string): Promise<string> {
    if (!file?.trim()) return this.index();
    const target = this.resolve(file.trim().replace(/\.md$/, '') + '.md');
    let text: string;
    try {
      text = await fs.readFile(target, 'utf8');
    } catch {
      throw new MemoryError(`Pas de note ${file} : lis d'abord la liste (sans fichier).`);
    }
    return text.length > READ_LIMIT
      ? `(début coupé, ${text.length} caractères)\n${text.slice(-READ_LIMIT)}`
      : text;
  }

  private async index(): Promise<string> {
    const files = await this.list();
    if (files.length === 0) return 'Mémoire vide.';
    const lines = [`Mémoire du projet (${this.dir}) :`];
    for (const relative of files) {
      const text = await fs.readFile(path.join(this.dir, relative), 'utf8').catch(() => '');
      const title = /^#\s+(.+)$/m.exec(text)?.[1] ?? '';
      lines.push(`- ${relative}${title ? ` : ${title}` : ''}`);
    }
    return lines.join('\n');
  }

  /** Every note, relative to the memory folder, the project note first. */
  async list(): Promise<string[]> {
    const out: string[] = [];
    const walk = async (relative: string) => {
      const entries = await fs
        .readdir(path.join(this.dir, relative), { withFileTypes: true })
        .catch(() => []);
      for (const entry of entries) {
        const child = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isDirectory()) await walk(child);
        else if (entry.name.endsWith('.md')) out.push(child);
      }
    };
    await walk('');
    return out.sort((a, b) =>
      a === 'projet.md' ? -1 : b === 'projet.md' ? 1 : a.localeCompare(b),
    );
  }

  /** A file of the memory, never outside it. */
  private resolve(relative: string): string {
    const target = path.resolve(this.dir, relative);
    if (!target.startsWith(path.resolve(this.dir) + path.sep)) {
      throw new MemoryError(`Hors de la mémoire : ${relative}`);
    }
    return target;
  }

  private append(relative: string, header: string, entry: string): Promise<void> {
    const run = this.queue.then(async () => {
      const target = this.resolve(relative);
      await fs.mkdir(path.dirname(target), { recursive: true });
      const exists = await fs.access(target).then(
        () => true,
        () => false,
      );
      await fs.appendFile(target, exists ? entry : header + entry);
    });
    this.queue = run.catch(() => {});
    return run;
  }
}
