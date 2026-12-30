import { afterEach, describe, expect, it, vi } from 'vitest';
import path from 'node:path';
import headless from '@xterm/headless';
import { choiceOnScreen } from '../../client/src/lib/aiChoice.js';
import { TerminalManager, type TerminalState } from '../src/terminals.js';

const FULL_SCREEN = path.resolve(import.meta.dirname, '../fake-agents/plein-ecran.mjs');

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What is seen: a blank left at the end of a line, as on Linux after a resize, does not show. */
function lines(term: headless.Terminal): string[] {
  const { active } = term.buffer;
  return Array.from(
    { length: term.rows },
    (_, i) =>
      active
        .getLine(active.baseY + i)
        ?.translateToString(true, 0, term.cols)
        .trimEnd() ?? '',
  );
}

/** A page: it draws what the server tells it, at the size the server tells it. */
function openPage(manager: TerminalManager, id: string): { term?: headless.Terminal } {
  const page: { term?: headless.Terminal } = {};
  manager.view(
    id,
    (state: TerminalState) => {
      page.term = new headless.Terminal({
        cols: state.cols,
        rows: state.rows,
        allowProposedApi: true,
        ...(state.reflow ? {} : { windowsPty: { backend: 'conpty', buildNumber: 19000 } }),
      });
      page.term.write(state.data);
    },
    (data) => page.term!.write(data),
    () => {},
    ({ cols, rows }) => page.term!.write('', () => page.term!.resize(cols, rows)),
  );
  return page;
}

describe('a program that draws the whole screen (ADR-0095)', () => {
  let manager: TerminalManager;
  afterEach(() => manager?.killAll());

  async function start(cols: number, rows: number): Promise<string> {
    manager = new TerminalManager({
      shells: [{ id: 'faux', label: 'faux', file: process.execPath, args: [FULL_SCREEN] }],
    });
    const { id } = manager.create({ shell: 'faux', cols, rows });
    const page = openPage(manager, id);
    await vi.waitFor(() => expect(lines(page.term!).join()).toContain(`pied ${cols}x${rows}`), {
      timeout: 10_000,
    });
    return id;
  }

  it('is drawn once on every page when one of them changes the size', async () => {
    const id = await start(120, 30);
    const pages = [openPage(manager, id), openPage(manager, id)];
    for (const [cols, rows] of [
      [120, 12],
      [60, 20],
      [150, 36],
    ]) {
      manager.resize(id, cols, rows);
      for (const page of pages) {
        await vi.waitFor(
          () => {
            const seen = lines(page.term!);
            expect(seen).toHaveLength(rows);
            expect(seen.filter((l) => l.startsWith('pied '))).toEqual([`pied ${cols}x${rows}`]);
            expect(seen.at(-1)).toBe(`pied ${cols}x${rows}`);
          },
          { timeout: 5000 },
        );
      }
    }
  });

  it('is given whole to a page that comes after the terminal got narrower', async () => {
    const id = await start(200, 20);
    const first = openPage(manager, id);
    for (const cols of [52, 120, 52]) {
      manager.resize(id, cols, 13);
      await wait(500);
    }
    const late = openPage(manager, id);
    await wait(300);
    expect(lines(late.term!)).toEqual(lines(first.term!));
    expect(lines(late.term!).at(-1)).toBe('pied 52x13');
  });
});

describe('what the screen of an AI waits for', () => {
  it('sees a menu, whose Enter would take the marked answer', () => {
    for (const screen of [
      ['Do you want to proceed?', '❯ 1. Yes', '  2. No', ''],
      ['│ › 2. No, and tell Codex what to do │', '╰──╯'],
      [
        'Is this a project you trust?',
        '❯ No, exit',
        '  Yes, I trust this folder',
        'Enter to confirm',
      ],
      ['Voulez-vous continuer ? (o/n)'],
      ['Proceed? [y/N]: '],
    ]) {
      expect(choiceOnScreen(screen), screen.join('\n')).toBe('choice');
    }
  });

  it('sees the input line, even under an old message that looks like a menu', () => {
    expect(
      choiceOnScreen(['❯ 1. faire ceci', '  2. puis cela', '● Fait.', '───', '❯ ', '───']),
    ).toBe('line');
    expect(
      choiceOnScreen(['On continue ? (o/n)', '› Ask Codex to do anything', '? for shortcuts']),
    ).toBe('line');
  });

  it('says nothing of a plain shell', () => {
    expect(choiceOnScreen(['PS D:\\projet> ', ''])).toBeUndefined();
    expect(choiceOnScreen([])).toBeUndefined();
  });
});
