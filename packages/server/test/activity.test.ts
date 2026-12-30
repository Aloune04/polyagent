import { describe, expect, it } from 'vitest';
import type { ActivityState } from '@multi-ide/shared';
import { menuMoves } from '../src/agents.js';
import {
  ActivityWatcher,
  echoesTyped,
  lastMessage,
  QUESTION_LIMIT,
  plainText,
  questionKey,
  waitingPrompt,
  waitingQuestion,
} from '../src/activity.js';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('reading a question in terminal output', () => {
  it('finds permission menus and yes/no prompts', () => {
    const claude =
      '\x1b[2J\x1b[1mDo you want to make this edit to App.tsx?\x1b[0m\r\n' +
      '\x1b[36m❯ 1. Yes\x1b[0m\r\n  2. Yes, and don’t ask again\r\n  3. No (esc)\r\n';
    expect(waitingQuestion(claude)).toBe('Do you want to make this edit to App.tsx?');
    // A message of Claude Code wrapped on several lines is read whole, from its bullet.
    expect(
      waitingQuestion(
        '● Plan : dev-front seul sur la PR 4, puis relecture et sécurité.\r\n' +
          '  Aucun agent créé. Je lance ce plan ? (o/n)\r\n',
      ),
    ).toBe(
      'Plan : dev-front seul sur la PR 4, puis relecture et sécurité. Aucun agent créé. Je lance ce plan ? (o/n)',
    );
    expect(waitingQuestion('Voulez-vous que j’ajoute un lien ? (o/n)\r\n')).toBe(
      'Voulez-vous que j’ajoute un lien ? (o/n)',
    );
    expect(waitingQuestion('Need to install create-vite@6\nOk to proceed? (y) ')).toBe(
      'Ok to proceed? (y)',
    );
    expect(waitingQuestion('Allow command `rm -rf dist`? [y/N]')).toMatch(/^Allow command/);
    // A numbered menu without the question line above still counts.
    expect(waitingQuestion('\n❯ 1. Yes\n  2. No')).toBeTruthy();
  });

  it('sees the question of a new folder, whose two choices have no number', () => {
    const claude =
      ' Quick safety check: Is this a project you created or one you trust? (Like your\r\n' +
      ' own code, a well-known open source project, or work from your team). If not,\r\n' +
      " take a moment to review what's in this folder first.\r\n\r\n" +
      " Claude Code'll be able to read, edit, and execute files here.\r\n\r\n" +
      ' ❯ No, exit\r\n   Yes, I trust this folder\r\n\r\n Enter to confirm · Esc to cancel\r\n';
    // A menu: a line typed into it would end on Enter, which picks « No, exit ».
    expect(waitingPrompt(claude)).toEqual({
      question: 'Claude Code demande s’il peut faire confiance à ce dossier',
      menu: true,
      options: ['No, exit', 'Yes, I trust this folder'],
      cursor: 0,
    });
  });

  it('reads the permission menu of Codex as a menu, its choices without what they do', () => {
    // Codex 0.179 asking for a tool, as its terminal draws it (21 Dec 2026): a choice may share
    // a line with the next one, after a cursor move.
    const codex =
      '\x1b[11;1H    ▸ Calling polyagent.memoire\x1b[33;3HField 1/1\r\n' +
      ' \x1b[1CAllow the polyagent MCP server to\x1b[1Crun\x1b[1Ctool\x1b[1C"memoire"?' +
      '\x1b[35;3H› 1. Allow                   Run the tool and continue\r\n' +
      '    2. Allow for this session  Run the tool and remember this choice for this session' +
      '      \x1b[1C  3. Always allow       \x1b[5CRun the tool and remember this choice for future tool calls\r\n' +
      '    4. Cancel                  Cancel this tool call\x1b[39;3Henter to submit | esc to cancel';
    expect(waitingPrompt(codex)).toMatchObject({
      question: 'Allow the polyagent MCP server to run tool "memoire"?',
      menu: true,
      options: ['Allow', 'Allow for this session', 'Always allow', 'Cancel'],
    });
  });

  it('never reads the help under the trust menu as a choice', () => {
    // Claude Code 2.1: the help line follows the choices without a blank line.
    const claude =
      ' Quick safety check: Is this a project you created or one you trust?\r\n\r\n' +
      ' ❯ No, exit\r\n   Yes, I trust this folder and its repository\r\n' +
      ' Enter to confirm · Esc to cancel\r\n';
    expect(waitingPrompt(claude)).toMatchObject({
      options: ['No, exit', 'Yes, I trust this folder and its repository'],
      cursor: 0,
    });
  });

  it('reads the trust question of a repository, as Claude Code 2.1.357 asks it', () => {
    const screen =
      ' Trust this repository?\r\n\r\n │ C:/projets/site\r\n' +
      ' │ Opened from C:\\donnees\\depots\\site\\agents\\chef-de-projet\r\n\r\n' +
      ' Files here can run code without asking.\r\n' +
      ' Learn more: https://code.claude.com/docs/en/permissions\r\n\r\n' +
      ' ❯ No, exit\r\n   Yes, I trust this repository\r\n\r\n enter to confirm · esc to cancel\r\n';
    const menu = { menu: true, cursor: 0, options: ['No, exit', 'Yes, I trust this repository'] };
    expect(waitingPrompt(screen)).toMatchObject(menu);
    // As really drawn: cursor moves instead of blank lines, the text stuck to the choices.
    expect(waitingPrompt(screen.replace(/(?:\r\n)+/g, '\x1b[1E'))).toMatchObject(menu);
  });

  it('answers a menu without numbers with arrows, then Enter', () => {
    const options = ['No, exit', 'Yes, I trust this folder'];
    expect(menuMoves(options, 0, 'oui')).toEqual(['\x1b[B', '\r']);
    expect(menuMoves(options, 0, '2')).toEqual(['\x1b[B', '\r']);
    expect(menuMoves(options, 0, '1')).toEqual(['\r']);
    expect(menuMoves(options, 1, 'non')).toEqual(['\x1b[A', '\r']);
    expect(menuMoves(options, 0, '3')).toBeUndefined();
    expect(menuMoves(options, 0, 'peut-être')).toBeUndefined();
  });

  it('tells what a permission menu is about and its choices', () => {
    const claude =
      '╭──────────────────────────────╮\r\n' +
      '│ Bash command                 │\r\n' +
      '│                              │\r\n' +
      '│   npm install left-pad       │\r\n' +
      '│   Installe une dépendance    │\r\n' +
      '│                              │\r\n' +
      '│ Do you want to proceed?      │\r\n' +
      '│ ❯ 1. Yes                     │\r\n' +
      '│   2. Yes, and don’t ask again for npm install commands │\r\n' +
      '│   3. No, and tell Claude what to do differently (esc) │\r\n' +
      '╰──────────────────────────────╯\r\n';
    expect(waitingPrompt(claude)).toEqual({
      question: 'Do you want to proceed?',
      menu: true,
      details: 'Bash command · npm install left-pad · Installe une dépendance',
      options: [
        'Yes',
        'Yes, and don’t ask again for npm install commands',
        'No, and tell Claude what to do differently (esc)',
      ],
    });
  });

  it('leaves out the spinner and status bar Claude Code redraws around a question', () => {
    const output =
      '● Je lance ce plan ? (o/n)\r\n\r\n' +
      '\x1b[2K\x1b[1A\x1b[G✢ Noodling… (2s · ↓ 1 tokens)\x1b[1B\x1b[G' +
      '⏵⏵ auto mode on (shift+tab to cycle) · esc to interrupt\x1b[1A\x1b[5C✻\x1b[3C✶';
    expect(waitingQuestion(output)).toBe('Je lance ce plan ? (o/n)');
    // Words a redraw spaces with cursor moves keep their spaces.
    expect(waitingQuestion('● Le\x1b[1Cchef\x1b[1Cattend.\x1b[1CJe\x1b[1Cfusionne ? (o/n)')).toBe(
      'Le chef attend. Je fusionne ? (o/n)',
    );
  });

  it('gives the same key to a question redrawn differently', () => {
    expect(questionKey('Je lance ce plan ? (o/n)')).toBe(questionKey('Je  lance ce plan ?(o/n) '));
    expect(questionKey('Je lance ce plan ? (o/n)')).not.toBe(questionKey('J’envoie ? (o/n)'));
  });

  it('knows a message typed to the agent and shown back is not its own question', () => {
    const typed = [
      'Ta question est arrivée coupée. Si tu attends une décision de la personne, reformule-la en entier sur une ligne, terminée par (o/n).',
    ];
    expect(
      echoesTyped(
        'ttends une décision de la personne, reformule-la en entier sur une ligne, terminée par (o/n). Wandering…',
        typed,
      ),
    ).toBe(true);
    expect(echoesTyped('Je fusionne la PR 4 ? (o/n)', typed)).toBe(false);
    expect(echoesTyped('Oui ? (o/n)', ['Oui ? (o/n)'])).toBe(false);
  });

  it('reads a long message of Claude Code whole, not only the end of the screen', () => {
    const long = Array.from({ length: 30 }, (_, i) => `Point ${i + 1} du plan à valider.`);
    const output = `● ${long.join('\r\n  ')}\r\n  Je lance ce plan ? (o/n)\r\n`;
    const question = waitingQuestion(output) ?? '';
    expect(question).toContain('Point 1 du plan');
    expect(question).toContain('Point 30 du plan');
    expect(question.endsWith('Je lance ce plan ? (o/n)')).toBe(true);
  });

  it('shows a cut with « … » when a question is longer than the limit', () => {
    const output = `● ${'mot '.repeat(600)}Je lance ce plan ? (o/n)\r\n`;
    const question = waitingQuestion(output) ?? '';
    expect(question.startsWith('…')).toBe(true);
    expect(question.length).toBeLessThanOrEqual(QUESTION_LIMIT);
    expect(question.endsWith('Je lance ce plan ? (o/n)')).toBe(true);
  });

  it('ignores ordinary output', () => {
    expect(
      waitingQuestion('Build réussi\r\n[agent] en attente de messages ; Ctrl+C pour quitter\r\n'),
    ).toBeUndefined();
    expect(waitingQuestion('root@vm:/home/claude# ')).toBeUndefined();
    expect(plainText('\x1b[31mrouge\x1b[0m\r\nligne')).toBe('rouge\nligne');
  });
});

describe('reading the last message of Claude Code', () => {
  it('keeps its last paragraph, not the tools it called nor its input box', () => {
    const output = [
      '● Je regarde où en est le projet.',
      '',
      '● polyagent - agents (MCP)(projet: "demo")',
      '  ⎿  2 agents',
      '',
      '● Bash(git log --oneline -3)',
      '  ⎿  abc123 Premier commit',
      '',
      '\x1b[1m⏺\x1b[0m L’étape 2 est finie. J’attends que le chef design',
      '  livre ses maquettes (branche agent/design).',
      '',
      '╭──────────────────────────╮',
      '│ >                        │',
      '╰──────────────────────────╯',
      '  ? for shortcuts',
    ].join('\r\n');
    expect(lastMessage(output)).toBe(
      'L’étape 2 est finie. J’attends que le chef design livre ses maquettes (branche agent/design).',
    );
  });

  it('finds nothing in the output of an AI that does not mark its messages', () => {
    expect(lastMessage('$ codex\nTerminé.\n')).toBeUndefined();
  });
});

describe('following an AI from its terminal', () => {
  it('goes from working to waiting on a question, and forgets it once answered', async () => {
    const seen: ActivityState['state'][] = [];
    const watcher = new ActivityWatcher((s) => seen.push(s.state), { quietMs: 40 });
    expect(watcher.state.state).toBe('idle');

    watcher.feed('Je modifie App.tsx…\r\n');
    expect(watcher.state.state).toBe('working');
    await wait(80);
    expect(watcher.state.state).toBe('idle');

    watcher.feed('Do you want to proceed? (y/n) ');
    await wait(80);
    expect(watcher.state).toMatchObject({
      state: 'waiting',
      question: 'Do you want to proceed? (y/n)',
    });

    // The answer starts a new burst: the old question no longer counts.
    watcher.feed('y\r\n');
    watcher.feed('Terminé.\r\n');
    await wait(80);
    expect(watcher.state.state).toBe('idle');
    expect(seen).toEqual(['working', 'idle', 'working', 'waiting', 'working', 'idle']);
    watcher.stop();
  });

  it('reads a menu of Codex while its title blinks, a blink not being activity', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 40 });
    // Codex 0.179 asking to run a command (21 Dec 2026), then blinking its title while it waits.
    watcher.feed(
      'Would you like to run the following command?\r\n\r\n' +
        '\x1b[7m› 1. Yes, proceed (y)\x1b[27m\r\n' +
        "  2. Yes, and don't ask again for commands that start with `git ls-remote`\r\n" +
        '  Press enter to confirm or esc to cancel',
    );
    for (let i = 0; i < 6; i++) {
      await wait(20);
      watcher.feed(
        `\x1b]0;[ ${i % 2 ? '!' : '.'} ] Action Required | Projet\x07\x1b[?2026h\x1b[?2026l`,
      );
    }
    await wait(80);
    expect(watcher.state).toMatchObject({
      state: 'waiting',
      menu: true,
      question: 'Would you like to run the following command?',
    });
    // A blink while it waits does not make it work again.
    watcher.feed('\x1b]0;[ ! ] Action Required | Projet\x07');
    expect(watcher.state.state).toBe('waiting');
    watcher.stop();
  });

  it('keeps the last message of Claude Code when it stops, even after text typed in', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 40 });
    watcher.feed('● Étape 1 finie. J’attends les maquettes.\r\n');
    await wait(80);
    expect(watcher.state).toMatchObject({
      state: 'idle',
      last: 'Étape 1 finie. J’attends les maquettes.',
    });
    // The person types in its input box: the message stays the last one.
    watcher.feed('> bonjour');
    await wait(80);
    expect(watcher.state.last).toBe('Étape 1 finie. J’attends les maquettes.');
    // A question in a message is read without its bullet.
    watcher.feed('● Je lance ce plan ? (o/n)\r\n');
    await wait(80);
    expect(watcher.state).toMatchObject({ state: 'waiting', question: 'Je lance ce plan ? (o/n)' });
    watcher.stop();
  });
});

describe('the start of a session of Claude Code (ADR-0091)', () => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  /** An animation that never leaves the terminal quiet, until stopped. */
  const animate = (watcher: ActivityWatcher) => {
    const timer = setInterval(() => watcher.feed('\x1b[3;5H✻ …'), 5);
    return () => clearInterval(timer);
  };

  it('is ready although its welcome screen never goes quiet', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 40 });
    const stop = animate(watcher);
    await wait(120);
    expect(watcher.state.state).toBe('working');
    const started = Date.now();
    watcher.hook({ hook_event_name: 'SessionStart', source: 'startup' });
    await wait(150);
    expect(watcher.state.state).toBe('idle');
    expect(watcher.state.since).toBeGreaterThan(started);
    // Its first message: its hooks say the rest.
    watcher.hook({ hook_event_name: 'UserPromptSubmit' });
    await wait(100);
    expect(watcher.state.state).toBe('working');
    stop();
    watcher.stop();
  });

  it('is at rest again once cleared, and a compaction does not stop its turn', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 20 });
    watcher.hook({ hook_event_name: 'UserPromptSubmit' });
    watcher.hook({ hook_event_name: 'SessionStart', source: 'compact' });
    await wait(60);
    expect(watcher.state.state).toBe('working');
    watcher.hook({ hook_event_name: 'Stop', last_assistant_message: 'Fini.' });
    await wait(400);
    expect(watcher.state.state).toBe('idle');
    const cleared = Date.now();
    await wait(5);
    watcher.hook({ hook_event_name: 'SessionStart', source: 'clear' });
    await wait(80);
    expect(watcher.state).toMatchObject({ state: 'idle' });
    expect(watcher.state.since).toBeGreaterThan(cleared);
    watcher.stop();
  });

  it('still sees a menu asked before the first message, open until it is answered', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 40 });
    watcher.hook({ hook_event_name: 'SessionStart', source: 'startup' });
    await wait(80);
    expect(watcher.state.state).toBe('idle');
    watcher.feed('Do you want to use this server?\r\n❯ 1. Yes\r\n  2. No\r\n');
    const stop = animate(watcher);
    await wait(120);
    expect(watcher.state).toMatchObject({ state: 'waiting', menu: true });
    await wait(200);
    expect(watcher.openMenu).toBeDefined();
    watcher.answered();
    await wait(120);
    expect(watcher.state.state).toBe('idle');
    stop();
    watcher.stop();
  });
});

describe('following Claude Code from its hooks (ADR-0048)', () => {
  const menu = 'Do you want to run `npm test`?\r\n❯ 1. Yes\r\n  2. No (esc)\r\n';

  it('reads a woken AI from its terminal again, until its first hook', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 20 });
    watcher.hook({ hook_event_name: 'Stop', last_assistant_message: 'Fait.' });
    await wait(400);
    const before = watcher.state.since;
    // Its terminal closed for a sleep; a new one, a new Claude Code loading its conversation.
    watcher.restart();
    expect(watcher.fromHooks).toBe(false);
    watcher.feed('Resuming conversation…\r\n> ');
    expect(watcher.state.state).toBe('working');
    await wait(60);
    expect(watcher.state.state).toBe('idle');
    expect(watcher.state.since).toBeGreaterThan(before);
  });

  it('works, waits and stops when its hooks say so, not when the terminal is quiet', async () => {
    const seen: string[] = [];
    const watcher = new ActivityWatcher((s) => seen.push(s.state), { quietMs: 20 });
    watcher.hook({ hook_event_name: 'UserPromptSubmit' });
    expect(watcher.fromHooks).toBe(true);
    expect(watcher.state.state).toBe('working');
    // A long silent thought is still work.
    await wait(60);
    expect(watcher.state.state).toBe('working');
    // A question in a form the terminal does not know still waits, with the hook's message.
    watcher.hook({
      hook_event_name: 'Notification',
      notification_type: 'permission_prompt',
      message: 'Claude needs your permission to use Bash',
    });
    expect(watcher.state).toMatchObject({
      state: 'waiting',
      question: 'Claude needs your permission to use Bash',
    });
    await wait(60);
    expect(watcher.state.state).toBe('waiting');
    watcher.hook({ hook_event_name: 'PostToolUse' });
    expect(watcher.state.state).toBe('working');
    watcher.hook({
      hook_event_name: 'Stop',
      last_assistant_message: 'Fait.\n\nLes tests passent.',
    });
    await wait(400);
    expect(watcher.state).toMatchObject({ state: 'idle', last: 'Les tests passent.' });
    // Terminal output at rest (a redraw, a typed line) does not make it work.
    watcher.feed('\x1b[2K> ');
    await wait(60);
    expect(watcher.state.state).toBe('idle');
    expect(seen).toEqual(['working', 'waiting', 'working', 'idle']);
    watcher.stop();
  });

  it('reads the question from the terminal, and works again once a known menu is answered', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 20 });
    watcher.hook({ hook_event_name: 'PreToolUse' });
    watcher.feed(menu);
    watcher.hook({ hook_event_name: 'Notification', notification_type: 'permission_prompt' });
    expect(watcher.state).toMatchObject({
      state: 'waiting',
      question: 'Do you want to run `npm test`?',
      menu: true,
    });
    // The menu goes away: the command runs.
    watcher.feed('\r\n● Bash(npm test)\r\n  ⎿  Running…\r\n'.repeat(40));
    await wait(60);
    expect(watcher.state.state).toBe('working');
    watcher.stop();
  });

  it('waits at the end of a turn that ends on a question, and ignores other notifications', async () => {
    const watcher = new ActivityWatcher(() => {}, { quietMs: 20 });
    watcher.hook({ hook_event_name: 'UserPromptSubmit' });
    watcher.hook({ hook_event_name: 'Notification', notification_type: 'auth_success' });
    expect(watcher.state.state).toBe('working');
    watcher.feed('● Je lance ce plan ? (o/n)\r\n');
    watcher.hook({ hook_event_name: 'Stop' });
    await wait(400);
    expect(watcher.state).toMatchObject({ state: 'waiting', question: 'Je lance ce plan ? (o/n)' });
    watcher.stop();
  });
});
