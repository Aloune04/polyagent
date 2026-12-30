import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/** A question an agent asked on purpose (`poser_question`), kept until it is answered. */
export interface Question {
  id: string;
  /** The agent that asked. */
  agent: string;
  text: string;
  createdAt: number;
  /** `rapport`: a report to its chef (`rendre_compte_chef`), closed once told, never answered. */
  kind?: 'rapport';
  /** When it was typed into the terminal of the one who answers. */
  deliveredAt?: number;
  /** When it was typed a second time because nobody answered. */
  remindedAt?: number;
  /** When the agent was answered. */
  answeredAt?: number;
  /** The answer the asker proposes, and why (ADR-0046). Never taken without the person. */
  defaut?: string;
  raison?: string;
}

/** The questions of a project on disk: a restart of the server loses none of them. */
export class QuestionStore {
  private questions: Question[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as { questions?: Question[] };
      this.questions = data.questions ?? [];
    } catch {
      this.questions = [];
    }
  }

  /** The questions not answered yet, oldest first. */
  open(): Question[] {
    return this.questions.filter((q) => !q.answeredAt);
  }

  /** The question an agent is still waiting an answer to, if any. */
  openFor(agent: string): Question | undefined {
    return this.open()
      .filter((q) => q.agent === agent && q.kind !== 'rapport')
      .at(-1);
  }

  async add(
    agent: string,
    text: string,
    now = Date.now(),
    kind?: Question['kind'],
    proposal: { defaut?: string; raison?: string } = {},
  ): Promise<Question> {
    const question: Question = {
      id: randomUUID().slice(0, 8),
      agent,
      text,
      createdAt: now,
      ...(kind ? { kind } : {}),
      ...(proposal.defaut ? { defaut: proposal.defaut } : {}),
      ...(proposal.defaut && proposal.raison ? { raison: proposal.raison } : {}),
    };
    this.questions.push(question);
    await this.save();
    return question;
  }

  async markDelivered(id: string, now = Date.now()): Promise<void> {
    const question = this.questions.find((q) => q.id === id);
    if (!question || question.deliveredAt) return;
    question.deliveredAt = now;
    await this.save();
  }

  async markReminded(id: string, now = Date.now()): Promise<void> {
    const question = this.questions.find((q) => q.id === id);
    if (!question || question.remindedAt) return;
    question.remindedAt = now;
    await this.save();
  }

  /** A report was told to its chef: it is closed. */
  async close(id: string, now = Date.now()): Promise<void> {
    const question = this.questions.find((q) => q.id === id);
    if (!question || question.answeredAt) return;
    question.deliveredAt ??= now;
    question.answeredAt = now;
    await this.save();
  }

  /** The agent was answered: every question it had open is closed (not its reports). */
  async answer(agent: string, now = Date.now()): Promise<boolean> {
    const open = this.open().filter((q) => q.agent === agent && q.kind !== 'rapport');
    if (open.length === 0) return false;
    for (const question of open) question.answeredAt = now;
    await this.save();
    return true;
  }

  /** An agent that is gone leaves no question behind. */
  async forget(agent: string): Promise<void> {
    const before = this.questions.length;
    this.questions = this.questions.filter((q) => q.agent !== agent);
    if (this.questions.length !== before) await this.save();
  }

  /** Writes the whole file, one write at a time. */
  private save(): Promise<void> {
    const content = `${JSON.stringify({ questions: this.questions }, null, 2)}\n`;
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
