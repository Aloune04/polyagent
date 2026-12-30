import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Orchestrator } from '../src/agents.js';
import { TerminalManager } from '../src/terminals.js';
import { normalize, VoiceAssistant } from '../src/voice.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

let root: string;
let terminals: TerminalManager;
let orchestrator: Orchestrator;
let workspace: WorkspaceManager;
let voice: VoiceAssistant;

async function start() {
  terminals = new TerminalManager({ shell: 'bash' });
  workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
  orchestrator = new Orchestrator(workspace, terminals, {
    buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
    watch: false,
    // The shell prompt counts as quiet at once: the overview says « travaille » otherwise.
    quietMs: 100,
  });
  await orchestrator.init();
  voice = new VoiceAssistant(orchestrator);
}

const say = (text: string, agentId?: string) => voice.handle(text, agentId);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  await orchestrator?.close();
  terminals?.killAll();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('voice commands (phase 8)', () => {
  it('sends what is said to the directeur first, when there is one (ADR-0071)', async () => {
    await start();
    const sent: string[] = [];
    let there = true;
    voice = new VoiceAssistant(orchestrator, {
      on: () => true,
      send: async (text) => (there ? (sent.push(text), true) : false),
    });
    expect(await say('Et l’agent aime son.')).toMatchObject({ intent: 'director', silent: true });
    expect(await say('oui')).toMatchObject({ intent: 'director' });
    expect(sent).toEqual(['Et l’agent aime son.', 'oui']);
    // « Commande : » goes to the fixed commands, and so does everything without a directeur.
    expect((await say('Commande : aide')).intent).toBe('help');
    there = false;
    expect((await say('aide')).intent).toBe('help');
    expect(sent).toHaveLength(2);
  });

  it('normalizes spoken French', () => {
    expect(normalize("Où en est l'agent 2 ?")).toBe('ou en est l agent 2');
  });

  it('answers « où en est l’agent 2 ? » and summarizes every agent', async () => {
    await start();
    await orchestrator.create({ name: 'Alice' });
    const bob = await orchestrator.create({ name: 'Bob' });
    await fs.writeFile(path.join(bob.worktreePath, 'src/App.tsx'), 'ERREUR\n');
    await orchestrator.rebuild(bob.id);
    // The changed files are read in the background after the build: wait for them.
    for (let i = 0; i < 100 && orchestrator.get(bob.id)?.changedFiles.length !== 1; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }

    const two = await say("Où en est l'agent 2 ?");
    expect(two).toMatchObject({ intent: 'status', ok: true });
    expect(two.reply).toMatch(/^Bob : le build échoue, 1 erreur dans App\.tsx, 1 fichier modifié/);
    expect((await say('où en est le deuxième agent')).reply).toMatch(/^Bob/);
    expect((await say('Où en est Alice ?')).reply).toBe(
      'Alice : build réussi, aucune modification.',
    );
    // How Whisper heard « Où en est l'agent Theme-son ? » in a real trial (ADR-0070).
    expect((await say("On est l'agent, Alice.")).reply).toMatch(/^Alice : build réussi/);
    expect((await say('On en est où avec Alice ?')).reply).toMatch(/^Alice : build réussi/);
    expect((await say('On est lagent Alice.')).reply).toMatch(/^Alice : build réussi/);
    // The overview says « travaille » while a terminal still prints: wait until all are quiet.
    for (
      let i = 0;
      i < 100 && orchestrator.list().some((a) => a.activity.state === 'working');
      i++
    ) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect((await say('Fais-moi le point')).reply).toBe(
      '2 agents. Alice : rien de nouveau. Bob : le build échoue.',
    );
  });

  it('finds the node to show by its label, file name or words', async () => {
    await start();
    const alice = await orchestrator.create({ name: 'Alice' });
    const bob = await orchestrator.create({ name: 'Bob' });
    await fs.mkdir(path.join(bob.worktreePath, 'src/components'), { recursive: true });
    await fs.writeFile(path.join(bob.worktreePath, 'src/components/TaskList.tsx'), 'export {};\n');
    await fs.writeFile(
      path.join(bob.worktreePath, 'architecture.json'),
      JSON.stringify({ nodes: [{ file: 'src/Api.ts', label: 'API', parent: 'src/App.tsx' }] }),
    );

    expect(await say('Montre-moi le nœud App', alice.id)).toMatchObject({
      intent: 'focus',
      focus: { agentId: 'alice', file: 'src/App.tsx' },
    });
    expect((await say('montre moi la task list')).focus).toEqual({
      agentId: 'bob',
      file: 'src/components/TaskList.tsx',
    });
    // A planned node (« à faire ») can be shown too.
    expect((await say('Montre-moi le nœud API')).focus).toEqual({
      agentId: 'bob',
      file: 'src/Api.ts',
    });
    expect((await say('montre moi le nœud paiement')).ok).toBe(false);
  });

  it('opens a file of the base branch in the explorer (ADR-0047)', async () => {
    await start();
    expect(await say('Ouvre le fichier App point tsx')).toMatchObject({
      intent: 'file',
      file: 'src/App.tsx',
      ok: true,
    });
    expect((await say('ouvre le fichier styles')).file).toBe('src/styles.css');
    expect((await say('ouvre le fichier paiement')).ok).toBe(false);
    expect((await say('ouvre le fichier')).reply).toBe('Quel fichier veux-tu ouvrir ?');
  });

  it('reads the proposed answers, then sends them after a « oui » (ADR-0046)', async () => {
    await start();
    expect((await say('accepte les propositions')).reply).toBe(
      'Aucune proposition n’attend ta réponse.',
    );
    const alice = await orchestrator.create({ name: 'Alice' });
    await orchestrator.ask(alice.id, 'Quel port : 4000 ou 5000 ?', { defaut: '4000' });
    const ask = await say('Accepte les propositions');
    expect(ask).toMatchObject({ intent: 'accept', ok: false });
    expect(ask.confirmation?.question).toBe(
      'Je vais répondre à 1 question avec la proposition de l’agent. Alice : « 4000 ». Tu confirmes ?',
    );
    // No AI in its terminal here: the answer cannot be typed, and it is said.
    const done = await say('oui');
    expect(done.intent).toBe('confirm');
    expect(done.reply).toContain('Pas envoyée à Alice');
    expect(orchestrator.get(alice.id)?.ask?.defaut).toBe('4000');
  });

  it('asks for a « oui » before merging, and merges only then', async () => {
    await start();
    const alice = await orchestrator.create({ name: 'Alice' });
    await fs.writeFile(
      path.join(alice.worktreePath, 'src/App.tsx'),
      'export const App = () => "Alice";\n',
    );
    await orchestrator.rebuild(alice.id);
    expect((await say("Commite l'agent Alice")).reply).toMatch(/C’est commité pour Alice/);

    const ask = await say('Fusionne Alice dans main');
    expect(ask).toMatchObject({ intent: 'merge', ok: false });
    expect(ask.confirmation?.question).toBe(
      'Je vais fusionner la branche agent/alice de Alice dans main. Tu confirmes ?',
    );
    expect(await say('non')).toMatchObject({ intent: 'cancel' });
    expect(orchestrator.get(alice.id)?.commitsAhead).toBe(1);
    expect((await say('oui')).reply).toBe('Il n’y a rien à confirmer pour le moment.');

    await say("fusionne l'agent 1");
    expect(await say('Oui, vas-y')).toMatchObject({
      intent: 'confirm',
      ok: true,
      reply: 'Alice est fusionné dans main.',
    });
    const main = await fs.readFile(path.join(workspace.projectPath, 'src/App.tsx'), 'utf8');
    expect(main).toContain('"Alice"');
  });

  it('confirms before discarding, and never pushes without a remote', async () => {
    await start();
    const alice = await orchestrator.create({ name: 'Alice' });
    await fs.writeFile(path.join(alice.worktreePath, 'src/New.ts'), 'export {};\n');
    await orchestrator.rebuild(alice.id);
    expect((await say('annule les modifications')).reply).toMatch(
      /annuler la modification non commitée de Alice|annuler les 1/,
    );
    await say('oui');
    expect(orchestrator.get(alice.id)?.changedFiles).toEqual([]);
    expect((await say('pousse sur GitHub')).reply).toMatch(/Aucun dépôt distant/);
  });

  it('never acts on another agent than the number that was said', async () => {
    await start();
    await orchestrator.create({ name: 'Alice' });
    expect(await say('supprime l’agent 3')).toMatchObject({
      intent: 'unknown',
      reply: 'Il n’y a pas d’agent 3 : il y en a 1.',
      ok: false,
    });
    expect((await say('oui')).reply).toBe('Il n’y a rien à confirmer pour le moment.');
    expect(orchestrator.get('alice')).toBeDefined();
  });

  it('creates an agent with the AI and task that were said', async () => {
    await start();
    const res = await say('Crée un agent nommé Carla avec Claude pour ajouter une page contact');
    expect(res).toMatchObject({ intent: 'create', ok: true });
    expect(orchestrator.get('carla')).toMatchObject({
      name: 'Carla',
      // Claude Code tells its state by its hooks (ADR-0048).
      command: expect.stringMatching(/^claude --settings "[^"]+carla\.json"$/),
      task: 'ajouter une page contact',
    });
    expect((await say('blabla')).intent).toBe('unknown');
  });
});
