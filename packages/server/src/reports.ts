import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * The reports kept for the directeur until it is free, written to disk: a restart of the
 * server loses none of them. A report is removed once it was typed into the directeur's
 * terminal; if the server stops between the two, it is typed again at the next start.
 */
export class ReportQueue {
  private reports: string[] = [];
  /** When each report was kept, in the same order. */
  private times: number[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as {
        reports?: unknown;
        times?: unknown;
      };
      const reports = Array.isArray(data.reports) ? data.reports : [];
      const times = Array.isArray(data.times) ? data.times : [];
      const now = Date.now();
      this.reports = [];
      this.times = [];
      // A file written before the times were kept dates its reports from this load.
      reports.forEach((report, i) => {
        if (typeof report !== 'string') return;
        this.reports.push(report);
        this.times.push(typeof times[i] === 'number' ? times[i] : now);
      });
    } catch {
      this.reports = [];
      this.times = [];
    }
  }

  get length(): number {
    return this.reports.length;
  }

  /** The oldest report, the next one to tell. */
  first(): string | undefined {
    return this.reports[0];
  }

  /** When the oldest report was kept. */
  since(): number | undefined {
    return this.times[0];
  }

  async push(report: string, now = Date.now()): Promise<void> {
    this.reports.push(report);
    this.times.push(now);
    await this.save();
  }

  /** Removes the oldest report, once told. */
  async shift(): Promise<void> {
    if (this.reports.length === 0) return;
    this.reports.shift();
    this.times.shift();
    await this.save();
  }

  /** Writes the whole file, one write at a time. */
  private save(): Promise<void> {
    const content = `${JSON.stringify({ reports: this.reports, times: this.times }, null, 2)}\n`;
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
