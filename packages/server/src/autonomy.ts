import fs from 'node:fs/promises';
import path from 'node:path';
import {
  BOARD_COLUMNS,
  type ActivityState,
  type AutonomyDecision,
  type BoardCard,
} from '@multi-ide/shared';
import { safeCommandOf } from './auto-validation.js';

/**
 * What the directeur may decide alone in the autonomy mode (ADR-0085). The server refuses the
 * rest itself: an AI may forget its instructions, not get past a refusal.
 */

/** The journal keeps the last decisions of a project, the newest last. */
const LOG_LIMIT = 100;
/** The same question of the same agent, decided this many times: it goes round in circles. */
export const SAME_QUESTION_LIMIT = 3;
/** Cards of the board neither done nor to validate, at most, when the directeur adds one. */
export const OPEN_CARDS_LIMIT = 10;
/** Cards created within this time of the first one are the same wave: an AI may add them singly. */
export const WAVE_MS = 10 * 60_000;

/** What stays the person's, wide on purpose: a doubt costs a question, not a mistake. */
const RESERVED: [RegExp, string][] = [
  [/(fusion|merge|\bpush|\bpouss(er|e|é))/i, 'une fusion ou un push'],
  [
    /(supprim|effac|[ée]cras|d[ée]trui|\bdelete|\bremove\b|\brm\b|\bdrop\b|reset --hard)/i,
    'une suppression',
  ],
  [
    /(en ligne|en production|d[ée]plo[iy]|deploy|publi(er|e|é|cation)\b|publish|mise en prod)/i,
    'une mise en ligne',
  ],
  [/(d[ée]pens|paie|payer|payant|ach[eèa]t|abonn|factur|budget|co[uû]ts?\b)/i, 'une dépense'],
  [
    /(mots? de passe|password|secret|\bjetons?\b|\btoken|\bcl[ée]s? (d.)?(api|priv|ssh|secr)|api[ _-]?key|identifiants? de connexion|\.env\b)/i,
    'une clé ou un mot de passe',
  ],
  [/(donn[ée]es? (personnel|client|sensible)|rgpd|gdpr|cookies?\b)/i, 'des données personnelles'],
  [
    /(juridi|mentions? l[ée]gale|licence|r[èe]gles? m[ée]tier|\bD-\d{1,5}\b|contrat)/i,
    'une règle juridique ou métier',
  ],
  [
    /((nouvelle|ajouter? (une|des|la|les)|cr[ée]er? (une|des)) cartes?\b|chang\w* (l.objectif|le but))/i,
    'une carte en plus ou un changement de but',
  ],
];

/** The subject that keeps this text for the person, or undefined. */
export function reservedSubject(...texts: (string | undefined)[]): string | undefined {
  const text = texts.filter(Boolean).join(' \n ');
  return RESERVED.find(([pattern]) => pattern.test(text))?.[1];
}

/** Why the directeur may not answer this request alone, or undefined when it may. */
export function reservedRequest(
  state: Pick<ActivityState, 'question' | 'details' | 'options' | 'menu' | 'cursor'>,
  lightCommands: readonly string[] = [],
): string | undefined {
  if (state.menu) {
    // « Trust this folder? » and its like, drawn without numbers.
    if (state.cursor !== undefined) return 'la confiance donnée à un dossier';
    if (/^(yes|oui)\b/i.test(state.options?.[0] ?? '')) {
      return safeCommandOf(state.details, lightCommands)
        ? undefined
        : 'une autorisation qui n’est pas une simple lecture ou vérification du projet';
    }
  }
  return reservedSubject(state.question, state.details, ...(state.options ?? []));
}

/**
 * Whether new cards join the last wave, start one, or are refused: two waves in a row during
 * which no card advanced (ADR-0089). `waves`: when each started, the newest last.
 */
export function nextWave(
  waves: readonly number[],
  advancedAt: number,
  now: number,
): 'same' | 'new' | 'stuck' {
  const last = waves.at(-1);
  if (last !== undefined && now - last < WAVE_MS) return 'same';
  const before = waves.at(-2);
  return before !== undefined && advancedAt < before ? 'stuck' : 'new';
}

/**
 * Whether a card went further than ever, « En cours » at least: coming back from the tests and
 * going there again is no progress. `furthest` is kept up to date.
 */
export function cardsAdvanced(
  furthest: Map<string, number>,
  cards: readonly Pick<BoardCard, 'id' | 'column'>[],
): boolean {
  let advanced = false;
  for (const { id, column } of cards) {
    const at = BOARD_COLUMNS.indexOf(column);
    if (at <= (furthest.get(id) ?? BOARD_COLUMNS.indexOf('todo'))) continue;
    furthest.set(id, at);
    advanced = true;
  }
  return advanced;
}

/** The journal of the decisions, on disk: read by the person when she comes back. */
export class AutonomyJournal {
  private entries: AutonomyDecision[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {}

  async load(): Promise<AutonomyDecision[]> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as unknown;
      this.entries = Array.isArray(data) ? (data as AutonomyDecision[]) : [];
    } catch {
      this.entries = [];
    }
    return this.list();
  }

  list(): AutonomyDecision[] {
    return [...this.entries];
  }

  async add(entry: AutonomyDecision): Promise<AutonomyDecision[]> {
    this.entries = [...this.entries, entry].slice(-LOG_LIMIT);
    const text = JSON.stringify(this.entries, null, 2);
    this.writing = this.writing
      .catch(() => undefined)
      .then(async () => {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        await fs.writeFile(this.file, text);
      });
    await this.writing;
    return this.list();
  }
}
