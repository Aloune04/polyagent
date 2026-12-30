import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentInfo } from '@multi-ide/shared';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Orchestrator, type OrchestratorOptions } from '../src/agents.js';
import { detectShells, TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));
const AI = `node "${fileURLToPath(new URL('./fixtures-ai.mjs', import.meta.url))}"`;
const CTRL_C = '\x03';

let root: string;
let terminals: TerminalManager;
let opened: Orchestrator[] = [];

async function start(folder: string, options: OrchestratorOptions = {}): Promise<Orchestrator> {
  const workspace = new WorkspaceManager({
    root: path.join(root, folder),
    template: TEMPLATE,
    install: false,
  });
  const orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch: false,
    quietMs: 300,
    readyTimeoutMs: 15_000,
    settleMs: 500,
    claudeHome: path.join(root, 'claude'),
    codexHome: path.join(root, 'codex'),
    // The tests look themselves (`checkAis`), when they want.
    aiCheckMs: 3_600_000,
    ...options,
  });
  await orchestrator.init();
  opened.push(orchestrator);
  return orchestrator;
}

function output(terminalId: string): string {
  let text = '';
  terminals.attach(
    terminalId,
    (data) => (text += data),
    () => {},
  )?.();
  return text;
}

async function until(check: () => boolean | Promise<boolean>, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (!(await check())) {
    if (Date.now() > end) throw new Error('Délai dépassé');
    await new Promise((r) => setTimeout(r, 50));
  }
}

const briefed = (of: Orchestrator, id: string) =>
  until(() => {
    const agent = of.get(id)!;
    return !agent.starting && output(agent.terminalId!).includes('reçu : [Polyagent] Tu es');
  });

/** The AI of an agent stops on its own: its terminal is back at the shell. */
async function crash(agent: AgentInfo) {
  terminals.write(agent.terminalId!, CTRL_C);
  await until(() => terminals.atShell(agent.terminalId!));
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
  const shell =
    process.platform === 'win32' ? detectShells().find((s) => s.id === 'gitbash')?.file : 'bash';
  terminals = new TerminalManager({ shell });
});

afterEach(async () => {
  for (const orchestrator of opened) await orchestrator.close();
  opened = [];
  terminals.killAll();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('an AI that stopped on its own (ADR-0087)', () => {
  it('is seen by the timer, told once, never started again alone, and restarted by the person', async () => {
    const of = await start('projet', { aiCheckMs: 300 });
    const said: string[] = [];
    of.on('announce', (a: { text: string }) => said.push(a.text));
    const agent = await of.create({ name: 'Front', role: 'dev-front', task: 'x', command: AI });
    await briefed(of, agent.id);
    const { terminalId } = of.get(agent.id)!;
    expect(of.get(agent.id)!.startError).toBeUndefined();

    await crash(of.get(agent.id)!);
    await until(() => Boolean(of.get(agent.id)!.startError));
    expect(of.get(agent.id)).toMatchObject({
      startError: expect.stringMatching(/^node s’est arrêté tout seul/) as string,
      attention: { kind: 'person', reason: 'son IA est arrêtée : à relancer' },
      activity: { state: 'idle' },
    });
    // Several looks later: still one announcement, the same terminal, no AI in it.
    await new Promise((r) => setTimeout(r, 3000));
    expect(said.filter((t) => t.includes('arrêtée'))).toEqual([
      'L’IA de Front s’est arrêtée. Relance-la depuis son panneau.',
    ]);
    expect(of.get(agent.id)!.terminalId).toBe(terminalId);
    expect(await terminals.atShell(terminalId!)).toBe(true);

    await of.wake(agent.id);
    await briefed(of, agent.id);
    await new Promise((r) => setTimeout(r, 2000));
    expect(of.get(agent.id)!.startError).toBeUndefined();
    expect(of.get(agent.id)!.terminalId).not.toBe(terminalId);
  }, 60_000);

  it('does not count one reading alone, nor an AI Polyagent put to sleep', async () => {
    const of = await start('projet', { aiCheckMs: 50 });
    const agent = await of.create({ name: 'Front', role: 'dev-front', task: 'x', command: AI });
    await briefed(of, agent.id);
    const look = vi.spyOn(terminals, 'atShell').mockResolvedValue(false);
    await until(() => look.mock.calls.length > 1);
    look.mockResolvedValueOnce(true);
    const before = look.mock.calls.length;
    await until(() => look.mock.calls.length > before + 3);
    expect(of.get(agent.id)!.startError).toBeUndefined();

    await of.sleep(agent.id);
    look.mockResolvedValue(true);
    await new Promise((r) => setTimeout(r, 300));
    expect(of.get(agent.id)!.sleep).toBe('veille');
    expect(of.get(agent.id)!.startError).toBeUndefined();
  }, 60_000);

  it('leaves alone an agent without an AI: no command, a plain command, a fake agent', async () => {
    const of = await start('projet');
    await of.create({ name: 'Vide' });
    await of.create({ name: 'Commande', command: 'node --version' });
    await of.create({ name: 'Factice', fake: 'composant' });
    const look = vi.spyOn(terminals, 'atShell').mockResolvedValue(true);
    await of.checkAis();
    expect(look).not.toHaveBeenCalled();
    expect(of.list().map((a) => a.startError)).toEqual([undefined, undefined, undefined]);
  }, 60_000);

  it('a stopped directeur is not ready: the question says why it waits, then reaches it', async () => {
    const direction = await start('direction', { direction: true });
    const director = await direction.create({ name: 'Directeur', role: 'directeur', command: AI });
    await briefed(direction, director.id);
    expect(direction.directorStatus()).toBe('ready');
    const project = await start('projet', {
      directorStatus: () => direction.directorStatus(),
      upward: () =>
        direction.directorReady() ? (text) => direction.tellDirector(text) : undefined,
    });
    const agent = await project.create({
      name: 'Front',
      role: 'dev-front',
      task: 'x',
      command: AI,
    });
    await briefed(project, agent.id);

    await crash(direction.get(director.id)!);
    // Looked at in quick succession here; five seconds apart otherwise.
    await direction.checkAis();
    expect(direction.directorStatus()).toBe('stopped');
    expect(direction.directorReady()).toBe(false);
    await expect(project.setAutonomy(true)).rejects.toThrow('L’IA du directeur est arrêtée');

    const asked = await project.ask(agent.id, 'Quelle couleur ?');
    expect(asked.delivered).toBe(false);
    expect(project.get(agent.id)!.ask?.held).toBe(
      'l’IA du directeur est arrêtée : relance-la dans l’onglet Direction',
    );

    await direction.wake(director.id);
    await briefed(direction, director.id);
    await until(async () => {
      await project.relayQuestions();
      return Boolean(project.get(agent.id)!.ask?.delivered);
    });
    await until(() => output(direction.get(director.id)!.terminalId!).includes('Quelle couleur ?'));
  }, 120_000);
});
