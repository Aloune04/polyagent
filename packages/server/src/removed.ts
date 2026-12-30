import fs from 'node:fs/promises';
import path from 'node:path';
import type { Difficulty } from '@multi-ide/shared';

/** An agent that was removed: where its AI kept its conversations, and who it was. */
export interface RemovedAgent {
  /** Its worktree: Claude Code names the folder of its conversations after it. */
  path: string;
  name: string;
  project: string;
  role?: string;
  model?: string;
  difficulty?: Difficulty;
  /** Served by another provider than Anthropic: its price is unknown. */
  provider?: boolean;
  removedAt: number;
}

/** Removed agents are forgotten after this long: the costs shown are those of the day. */
const KEEP_MS = 3 * 24 * 3600_000;

/**
 * The agents removed since a few days, on disk. Their conversations stay where Claude Code
 * keeps them, so the costs of the day can still count what they spent after they are gone.
 */
export class RemovedAgents {
  private agents: RemovedAgent[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as { agents?: RemovedAgent[] };
      this.agents = (data.agents ?? []).filter(
        (a) => typeof a?.path === 'string' && typeof a?.name === 'string',
      );
    } catch {
      this.agents = [];
    }
  }

  list(): RemovedAgent[] {
    return [...this.agents];
  }

  async add(agent: RemovedAgent): Promise<void> {
    const limit = agent.removedAt - KEEP_MS;
    this.agents = [...this.agents.filter((a) => a.removedAt >= limit), agent];
    await this.save();
  }

  /** Writes the whole file, one write at a time. */
  private save(): Promise<void> {
    const content = `${JSON.stringify({ agents: this.agents }, null, 2)}\n`;
    this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp`;
        await fs.writeFile(tmp, content);
        await fs.rename(tmp, this.file);
      });
    return this.writing;
  }
}
