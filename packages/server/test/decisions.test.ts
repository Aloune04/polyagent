import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpleGit } from 'simple-git';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Orchestrator } from '../src/agents.js';
import { DECISIONS_FILE, parseDecisions, setDecisionStatus } from '../src/metier.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

const DECISIONS = `# Décisions

## D-001 Les factures sont numérotées sans trou

- Équipe : juridique
- Source : CGI, annexe II, art. 242 nonies A
- Statut : à valider

## D-002 Un devis expire au bout de 30 jours

- Équipe : juridique
- Source : aucune
- Statut : à valider
`;

let root: string;
let orchestrator: Orchestrator | undefined;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-decisions-'));
});

afterEach(async () => {
  await orchestrator?.close();
  orchestrator = undefined;
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('the person settles a business decision (ADR-0052)', () => {
  it('rewrites the status, and gives an unsourced decision the person as its source', () => {
    const validated = parseDecisions(setDecisionStatus(DECISIONS, 'D-002', 'validée'));
    expect(validated[1]).toMatchObject({
      source: 'décision de la personne',
      status: 'validée',
      sourced: true,
    });
    expect(validated[0].status).toBe('à valider');
    const refused = parseDecisions(setDecisionStatus(DECISIONS, 'D-001', 'refusée'));
    expect(refused[0]).toMatchObject({
      status: 'refusée',
      source: 'CGI, annexe II, art. 242 nonies A',
    });
    // A decision without a status line gets one.
    expect(setDecisionStatus('## D-009 Titre\n\n- Équipe : design\n', 'D-009', 'validée')).toBe(
      '## D-009 Titre\n\n- Source : décision de la personne\n- Équipe : design\n- Statut : validée\n',
    );
    expect(() => setDecisionStatus(DECISIONS, 'D-404', 'validée')).toThrow('introuvable');
  });

  it('commits only the decisions file on the base branch, and keeps a refusal for the coach', async () => {
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, new TerminalManager({ shell: 'bash' }), {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      watch: false,
    });
    await orchestrator.init();
    const project = workspace.projectPath;
    const git = simpleGit(project);
    await fs.mkdir(path.join(project, 'docs/metier'), { recursive: true });
    await fs.writeFile(path.join(project, DECISIONS_FILE), DECISIONS);
    await git.add('.');
    await git.raw(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-m', 'Décisions']);
    // A change of the person, not committed: it must stay out of the commit.
    await fs.writeFile(path.join(project, 'NOTES.md'), 'brouillon\n');

    expect(await orchestrator.decide('d-002', 'valider')).toEqual({ status: 'validée' });
    const log = await git.log({ maxCount: 1 });
    expect(log.latest?.message).toBe('Décision D-002 validée par la personne');
    expect((await git.show(['--name-only', '--format=', 'HEAD'])).trim()).toBe(DECISIONS_FILE);
    expect((await git.status()).not_added).toContain('NOTES.md');
    expect((await orchestrator.metier()).decisions[1]).toMatchObject({ status: 'validée' });

    await expect(orchestrator.decide('D-001', 'refuser')).rejects.toThrow('pourquoi');
    await expect(orchestrator.decide('D-001', 'effacer')).rejects.toThrow('valider ou refuser');
    await expect(orchestrator.decide('D-404', 'valider')).rejects.toThrow('introuvable');
    expect(await orchestrator.decide('D-001', 'refuser', 'Le CGI ne s’applique pas ici')).toEqual({
      status: 'refusée',
      coach: 'gardé',
    });
    const kept = JSON.parse(
      await fs.readFile(path.join(workspace.statePath, 'corrections-metier.json'), 'utf8'),
    ) as { text: string }[];
    expect(kept[0].text).toContain('Le CGI ne s’applique pas ici');

    // A coach arrives: at each rest it gets the oldest kept refusal, then the file is emptied.
    await orchestrator.decide('D-002', 'refuser', 'Seuil faux');
    const typed: string[] = [];
    const message = vi
      .spyOn(orchestrator, 'message')
      .mockImplementation(async (_id: string, text: string) => {
        typed.push(text);
        return {} as never;
      });
    const give = (
      orchestrator as unknown as { giveKeptCorrection(a: { info: { id: string } }): Promise<void> }
    ).giveKeptCorrection.bind(orchestrator);
    const keptFile = path.join(workspace.statePath, 'corrections-metier.json');
    await give({ info: { id: 'coach' } });
    expect(typed).toHaveLength(1);
    expect(typed[0]).toContain('Le CGI ne s’applique pas ici');
    expect(JSON.parse(await fs.readFile(keptFile, 'utf8'))).toHaveLength(1);
    await give({ info: { id: 'coach' } });
    expect(typed[1]).toContain('Seuil faux');
    await expect(fs.access(keptFile)).rejects.toThrow();
    await give({ info: { id: 'coach' } });
    expect(typed).toHaveLength(2);
    message.mockRestore();
  }, 60_000);
});
