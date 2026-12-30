import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Orchestrator } from '../src/agents.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

let root: string;
let installs: number;
let release: () => void;

/** An install that takes until the test lets it go, and leaves a `node_modules`. */
function installer(appPath: string): Promise<void> {
  installs += 1;
  return new Promise((resolve) => {
    release = () => {
      void fs.mkdir(path.join(appPath, 'node_modules'), { recursive: true }).then(() => resolve());
    };
    if (installs === 1) release();
  });
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-dependances-'));
  installs = 0;
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('shared dependencies that follow the lockfile (ADR-0049)', () => {
  it('installs again only when the lockfile of the base branch changes', async () => {
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, installer });
    await workspace.prepare();
    expect(installs).toBe(1);
    const lock = path.join(workspace.appPath, 'package-lock.json');
    // No lockfile: nothing to follow.
    expect(await workspace.dependenciesStale()).toBe(false);
    // The first lockfile seen is taken as installed.
    await fs.writeFile(lock, '{"lockfileVersion":3}');
    expect(await workspace.dependenciesStale()).toBe(false);
    await fs.writeFile(lock, '{"lockfileVersion":3,"packages":{"a":{}}}');
    expect(await workspace.dependenciesStale()).toBe(true);
    const done = workspace.reinstall();
    release();
    await done;
    expect(installs).toBe(2);
    expect(await workspace.dependenciesStale()).toBe(false);
  });

  it('installs once when several callers come at the same time', async () => {
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, installer });
    const orchestrator = new Orchestrator(workspace, new TerminalManager({ shell: 'bash' }), {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      watch: false,
    });
    await orchestrator.init();
    const lock = path.join(workspace.appPath, 'package-lock.json');
    await fs.writeFile(lock, '{"lockfileVersion":3}');
    await orchestrator.followDependencies();
    expect(installs).toBe(1);

    await fs.writeFile(lock, '{"lockfileVersion":3,"packages":{"b":{}}}');
    const first = orchestrator.followDependencies();
    // Let the first call reach the install before the second comes.
    await new Promise((r) => setTimeout(r, 50));
    const second = orchestrator.followDependencies();
    release();
    await Promise.all([first, second]);
    expect(installs).toBe(2);
    await orchestrator.close();
  });
});
