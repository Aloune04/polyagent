import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import type { LiveState } from '@multi-ide/shared';
import { syncTree } from '../src/sync.js';
import { LiveManager } from '../src/live.js';
import { Orchestrator } from '../src/agents.js';
import { createApp, type App } from '../src/app.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
// Real Vite needs the demo project's dependencies, installed by `pnpm dev` on first run.
const MODULES = fileURLToPath(
  new URL('../../../.workspaces/project/node_modules', import.meta.url),
);
const hasModules = await fs
  .access(path.join(MODULES, 'vite'))
  .then(() => true)
  .catch(() => false);

let tmp: string;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-live-'));
});
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('syncTree', () => {
  it('mirrors sources, writes only what changed and skips dependencies', async () => {
    const src = path.join(tmp, 'src');
    const dest = path.join(tmp, 'dest');
    await fs.mkdir(path.join(src, 'a/b'), { recursive: true });
    await fs.mkdir(path.join(src, 'node_modules/pkg'), { recursive: true });
    await fs.writeFile(path.join(src, 'a/b/one.ts'), '1');
    await fs.writeFile(path.join(src, 'two.ts'), '2');
    await fs.writeFile(path.join(src, 'node_modules/pkg/index.js'), 'x');

    expect((await syncTree(src, dest)).sort()).toEqual(['a/b/one.ts', 'two.ts']);
    await expect(fs.access(path.join(dest, 'node_modules'))).rejects.toThrow();
    expect(await syncTree(src, dest)).toEqual([]);

    await fs.writeFile(path.join(src, 'two.ts'), '2bis');
    await fs.rm(path.join(src, 'a'), { recursive: true });
    expect((await syncTree(src, dest)).sort()).toEqual(['a', 'two.ts']);
    expect(await fs.readFile(path.join(dest, 'two.ts'), 'utf8')).toBe('2bis');
    await expect(fs.access(path.join(dest, 'a'))).rejects.toThrow();
  });
});

describe.skipIf(!hasModules)('live preview with a real Vite server', () => {
  let app: App;

  afterEach(async () => {
    await app?.close();
  });

  it('serves the last successful build live and hot-updates it, never a broken one', async () => {
    const terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root: tmp, template: TEMPLATE, install: false });
    const live = new LiveManager({
      root: path.join(tmp, 'live'),
      modules: MODULES,
      firstPort: 5600,
    });
    // A fast stand-in build: only `tsc --noEmit`, using the demo project's TypeScript.
    const orchestrator = new Orchestrator(workspace, terminals, {
      live,
      buildCommand: {
        cmd: process.execPath,
        args: [path.join(MODULES, 'typescript/bin/tsc'), '--noEmit'],
      },
      debounceMs: 100,
    });
    await orchestrator.init();
    await fs.symlink(MODULES, path.join(workspace.projectPath, 'node_modules'));
    app = createApp({ terminals, orchestrator });
    await new Promise<void>((r) => app.server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;

    const running = new Promise<LiveState>((resolve) =>
      live.on(
        'state',
        (_id: string, state: LiveState) => state.status === 'running' && resolve(state),
      ),
    );
    const agent = await orchestrator.create({ name: 'Live' });
    expect(agent.build.status).toBe('success');
    await running;

    const page = await (await fetch(`${base}/live/live/`)).text();
    expect(page).toContain('/live/live/@vite/client');
    expect(page).toContain('data-mide-new');
    const appModule = async () => (await fetch(`${base}/live/live/src/App.tsx`)).text();
    expect(await appModule()).toContain('Les agents construisent cette page.');

    const appFile = path.join(agent.worktreePath, 'src/App.tsx');
    const original = await fs.readFile(appFile, 'utf8');
    const waitBuild = (run: number) =>
      new Promise<string>((resolve) => {
        const check = () => {
          const b = orchestrator.get(agent.id)!.build;
          if (b.run >= run && (b.status === 'success' || b.status === 'failed') && !b.stale) {
            resolve(b.status);
          } else setTimeout(check, 50);
        };
        check();
      });

    // A type error: the build fails and the live preview keeps the previous version.
    const run = orchestrator.get(agent.id)!.build.run;
    await fs.writeFile(
      appFile,
      original.replace('cette page.</p>', 'cette page.</p>{1 + "x" * 2}'),
    );
    expect(await waitBuild(run + 1)).toBe('failed');
    expect(await appModule()).not.toContain('"x" * 2');

    // A valid change reaches the live preview.
    await fs.writeFile(appFile, original.replace('cette page.', 'cette page, en direct.'));
    expect(await waitBuild(run + 2)).toBe('success');
    await expect.poll(appModule, { timeout: 5000 }).toContain('en direct.');

    // Its project in the background: the dev server stops, the snapshot stays. Asked for, the
    // preview starts again.
    await live.sleep();
    expect(live.state(agent.id).status).toBe('stopped');
    expect((await fetch(`${base}/live/live/`)).status).toBe(503);
    await expect.poll(appModule, { timeout: 20_000 }).toContain('en direct.');

    await orchestrator.remove(agent.id);
    expect((await fetch(`${base}/live/live/`)).status).toBe(404);
  }, 60_000);
});
