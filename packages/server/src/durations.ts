import fs from 'node:fs/promises';
import path from 'node:path';
import {
  estimateDuration,
  type Difficulty,
  type DurationEstimate,
  type DurationSample,
} from '@multi-ide/shared';

/** The tasks kept: the most recent ones tell best how long the next will take. */
const KEEP = 300;
/** A task shorter than this was no task (an agent that only answered a question). */
const MIN_TASK_MS = 30_000;

/**
 * How long finished tasks kept an agent at work, by role and difficulty, on disk and for every
 * project: the directeur is told how long a task should take from what the same kind took before.
 */
export class DurationLog {
  private samples: DurationSample[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly file: string,
    private readonly options: { minMs?: number } = {},
  ) {}

  async load(): Promise<void> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as {
        samples?: DurationSample[];
      };
      this.samples = (data.samples ?? []).filter(
        (s) => Number.isFinite(s?.ms) && Number.isFinite(s?.at),
      );
    } catch {
      this.samples = [];
    }
  }

  list(): DurationSample[] {
    return [...this.samples];
  }

  /** Keeps what a finished task took; true when it was long enough to count. */
  async add(
    role: string | undefined,
    difficulty: Difficulty | undefined,
    ms: number,
    at = Date.now(),
  ) {
    if (!(ms >= (this.options.minMs ?? MIN_TASK_MS))) return false;
    this.samples = [...this.samples, { role, difficulty, ms: Math.round(ms), at }].slice(-KEEP);
    await this.save();
    return true;
  }

  estimate(role?: string, difficulty?: Difficulty): DurationEstimate | undefined {
    return estimateDuration(this.samples, role, difficulty);
  }

  /** Writes the whole file, one write at a time. */
  private save(): Promise<void> {
    const content = `${JSON.stringify({ samples: this.samples }, null, 2)}\n`;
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
