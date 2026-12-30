import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Orchestrator } from '../src/agents.js';
import { guardSettings, SECRET_ENV, withoutSecrets } from '../src/guards.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));

describe('guards around the agents (ADR-0056)', () => {
  it('denies pushes, gh and the reading of secret files, and the bypass mode', () => {
    const { permissions } = guardSettings();
    for (const rule of [
      'Bash(git push:*)',
      'Bash(gh:*)',
      'Bash(git remote set-url:*)',
      'Read(**/.env)',
      'Edit(**/.env)',
      'Read(~/.ssh/**)',
      'Read(**/.git-credentials)',
    ]) {
      expect(permissions.deny).toContain(rule);
    }
    // Reading the remote stays allowed (the auto mode answers `git remote -v`).
    expect(permissions.deny).not.toContain('Bash(git remote:*)');
    expect(permissions.disableBypassPermissionsMode).toBe('disable');
    expect(withoutSecrets()).toMatchObject({ MULTI_IDE_GIT_TOKEN: null, GH_TOKEN: null });
    expect(Object.keys(withoutSecrets())).toEqual([...SECRET_ENV]);
  });

  describe('in a real terminal', () => {
    let root: string;
    let terminals: TerminalManager;
    let orchestrator: Orchestrator;
    const saved = process.env.MULTI_IDE_GIT_TOKEN;

    beforeEach(async () => {
      root = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-guards-'));
      process.env.MULTI_IDE_GIT_TOKEN = 'jeton-du-serveur';
    });

    afterEach(async () => {
      if (saved === undefined) delete process.env.MULTI_IDE_GIT_TOKEN;
      else process.env.MULTI_IDE_GIT_TOKEN = saved;
      await orchestrator?.close();
      terminals?.killAll();
      await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    });

    it('gives no token of the server to the terminal of an agent', async () => {
      terminals = new TerminalManager({ shell: 'bash' });
      const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
      orchestrator = new Orchestrator(workspace, terminals, { watch: false });
      await orchestrator.init();
      const a = await orchestrator.create({ name: 'Alice' });
      let text = '';
      terminals.attach(
        a.terminalId!,
        (data) => (text += data),
        () => {},
      );
      terminals.write(
        a.terminalId!,
        'echo "jeton=[${MULTI_IDE_GIT_TOKEN:-aucun}] git=[$GIT_TERMINAL_PROMPT/$GCM_INTERACTIVE/$GIT_ASKPASS]"\r',
      );
      const end = Date.now() + 5000;
      while (!text.includes('jeton=[') && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(text).toContain('jeton=[aucun]');
      expect(text).not.toContain('jeton-du-serveur');
      // Git asks for no password: no GitHub sign-in window opens on the person's screen.
      expect(text).toContain('git=[0/never/false]');
    }, 20_000);
  });
});
