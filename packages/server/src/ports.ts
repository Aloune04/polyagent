/**
 * One port per project (ADR-0057, part 3). Polyagent listens on its own port (4000) and gives
 * the previews a range (5300 and on); a project's own development server (Vite, Spring…) must
 * use neither, nor the port of another project. The registry keeps a port for each project in
 * `ports.json`, in Polyagent's data folder: the port its configuration already says when that
 * one is free of conflicts, else the next free one from 6001 (6000 is refused by the browsers).
 */
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

/** First port given to a project whose configuration says none, or a taken one. */
export const FIRST_PROJECT_PORT = 6001;
/**
 * Ports the browsers refuse to open (ERR_UNSAFE_PORT in Chrome, the same list in Firefox): a
 * project's preview there would never show, 6000 first of all.
 */
export const BROWSER_BLOCKED = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465,
  512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993,
  995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668,
  6669, 6679, 6697, 10080,
]);
/** Why a port of `BROWSER_BLOCKED` is never given: nobody takes it, the browsers refuse it. */
const BLOCKED_REASON = 'un port que les navigateurs refusent (ERR_UNSAFE_PORT)';
/** Ports looked at, from `FIRST_PROJECT_PORT`, for a free one. */
const SEARCH = 1000;

/** A port written in the project's configuration, and the file that says it. */
export interface DetectedPort {
  port: number;
  file: string;
}

/** The port of a project, and why its configuration's port could not be kept. */
export interface ProjectPort {
  port: number;
  /** Where the configuration says it, when it does. */
  file?: string;
  /** The configuration's port, taken by Polyagent or another project: to change there. */
  conflict?: DetectedPort & { reason: string };
}

/** What Polyagent itself uses: never given to a project. */
export interface ReservedPorts {
  server: number;
  /** First port of the previews, and how many they take. */
  previews: { first: number; count: number };
}

const CONFIGS: { file: RegExp; port: RegExp }[] = [
  // Vite: `server: { port: 5173 }`.
  { file: /^vite\.config\.(ts|js|mjs|mts|cjs)$/, port: /\bport\s*:\s*(\d{2,5})/ },
  // A script started with `--port 3000`, `--port=3000` or `PORT=3000`.
  { file: /^package\.json$/, port: /(?:--port[= ]|\bPORT=)(\d{2,5})/ },
  // Spring Boot.
  { file: /^application(-[\w-]+)?\.properties$/, port: /^\s*server\.port\s*=\s*(\d{2,5})/m },
  {
    file: /^application(-[\w-]+)?\.ya?ml$/,
    port: /^server:\s*\n(?:\s+.*\n)*?\s+port:\s*(\d{2,5})/m,
  },
];

/** Folders where a project keeps its configuration, from its root. */
const FOLDERS = ['', 'frontend', 'front', 'web', 'client', 'app', 'backend', 'back', 'server'];
const SPRING = path.join('src', 'main', 'resources');

/**
 * The ports the project's configuration already says: its root and its usual subfolders
 * (`frontend/`, `backend/`…), Spring's `src/main/resources` included. Never `.env` files, which
 * hold secrets.
 */
export async function detectProjectPorts(project: string): Promise<DetectedPort[]> {
  const found: DetectedPort[] = [];
  const dirs = FOLDERS.flatMap((f) => [f, path.join(f, SPRING)]);
  for (const dir of dirs) {
    const names = await fs.readdir(path.join(project, dir)).catch(() => [] as string[]);
    for (const name of names.sort()) {
      const config = CONFIGS.find((c) => c.file.test(name));
      if (!config) continue;
      const text = await fs.readFile(path.join(project, dir, name), 'utf8').catch(() => '');
      const match = config.port.exec(text);
      const port = match ? Number(match[1]) : 0;
      if (port >= 1024 && port <= 65535) {
        found.push({ port, file: path.join(dir, name).replace(/\\/g, '/') });
      }
    }
  }
  return found;
}

/** Whether nothing listens on this port of this machine. */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

const sameProject = (a: string, b: string) =>
  process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;

export class PortRegistry {
  private ports: Record<string, number> = {};
  private loaded?: Promise<void>;

  constructor(
    readonly file: string,
    readonly reserved: ReservedPorts,
    /** Whether a port is free on the machine (tests replace it). */
    private readonly isFree: (port: number) => Promise<boolean> = portFree,
  ) {}

  private load(): Promise<void> {
    this.loaded ??= fs.readFile(this.file, 'utf8').then(
      (text) => {
        const data = JSON.parse(text) as { projects?: Record<string, number> };
        this.ports = data.projects ?? {};
      },
      () => {
        this.ports = {};
      },
    );
    return this.loaded;
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, `${JSON.stringify({ projects: this.ports }, null, 2)}\n`);
  }

  /** Why Polyagent or another project already uses this port, or undefined. */
  reason(port: number, project: string): string | undefined {
    const { server, previews } = this.reserved;
    if (port === server) return `le port de Polyagent (${server})`;
    if (BROWSER_BLOCKED.has(port)) return BLOCKED_REASON;
    if (port >= previews.first && port < previews.first + previews.count) {
      return `la plage des aperçus de Polyagent (${previews.first} à ${previews.first + previews.count - 1})`;
    }
    const other = Object.entries(this.ports).find(
      ([p, used]) => used === port && !sameProject(p, project),
    );
    return other ? `le projet ${path.basename(other[0])}` : undefined;
  }

  /** The port of each project, by its folder. */
  async list(): Promise<Record<string, number>> {
    await this.load();
    return { ...this.ports };
  }

  /**
   * The project's port: the one kept for it, else the one its configuration says, when free of
   * conflicts; else the next free one from 6001, with the conflict to fix in its configuration.
   */
  async assign(project: string, detected: DetectedPort[]): Promise<ProjectPort> {
    await this.load();
    const key = Object.keys(this.ports).find((p) => sameProject(p, project)) ?? project;
    const said = detected[0];
    const conflict = said && this.reason(said.port, key);
    const kept = this.ports[key];
    let port: number | undefined;
    // The configuration is the truth when it can be; else the port given before stays.
    if (said && !conflict) port = said.port;
    else if (kept !== undefined && !this.reason(kept, key)) port = kept;
    else {
      for (let p = FIRST_PROJECT_PORT; p < FIRST_PROJECT_PORT + SEARCH; p++) {
        if (!this.reason(p, key) && (await this.isFree(p))) {
          port = p;
          break;
        }
      }
    }
    if (port === undefined) throw new Error('Aucun port libre pour ce projet');
    if (this.ports[key] !== port) {
      this.ports[key] = port;
      await this.save();
    }
    const where = detected.find((d) => d.port === port);
    return {
      port,
      ...(where ? { file: where.file } : {}),
      ...(said && conflict && said.port !== port
        ? { conflict: { ...said, reason: conflict } }
        : {}),
    };
  }
}

/**
 * What an agent of the project reads about its port, in its instructions: the port to use, and
 * the configuration to change when it says a port taken by Polyagent or another project.
 */
export function portText(port: ProjectPort | undefined): string {
  if (!port) return '';
  // A port the browsers refuse is taken by nobody: said as it is.
  const why =
    port.conflict?.reason === BLOCKED_REASON
      ? 'que les navigateurs refusent (ERR_UNSAFE_PORT)'
      : `déjà pris par ${port.conflict?.reason}`;
  const fix = port.conflict
    ? `\n- \`${port.conflict.file}\` dit le port ${port.conflict.port}, ${why} : remplace-le par ${port.port} si ta tâche touche ce fichier, ou signale-le à ton chef.`
    : '';
  return `
## Port du projet

- Le serveur de développement de ce projet (Vite, Spring…) écoute sur le port **${port.port}**.
  Polyagent le lui réserve : jamais 4000 (Polyagent), ni ses aperçus, ni le port d'un autre projet.
- Une configuration nouvelle (\`vite.config\`, \`application.properties\`, script \`--port\`) prend
  ce port, pas une valeur par défaut comme 5173, 3000 ou 8080.${fix}
`;
}
