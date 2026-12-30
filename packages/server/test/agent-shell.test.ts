import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prepareAgentShell } from '../src/agent-shell.js';
import { TerminalManager } from '../src/terminals.js';

const dirs: string[] = [];
const managers: TerminalManager[] = [];
const tmp = async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-agentshell-'));
  dirs.push(dir);
  return dir;
};

afterEach(async () => {
  for (const m of managers.splice(0)) m.killAll();
  for (const d of dirs.splice(0)) await fs.rm(d, { recursive: true, force: true });
});

function output(manager: TerminalManager, id: string, needle: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error(`Timeout, got: ${buffer}`)), 8000);
    manager.attach(
      id,
      (data) => {
        buffer += data;
        if (buffer.includes(needle)) {
          clearTimeout(timer);
          resolve(buffer);
        }
      },
      () => {},
    );
  });
}

describe.skipIf(process.platform === 'win32')('agent shell (ADR-0067)', () => {
  it('writes harmless ssh-add and ssh-agent, and a start-up file', async () => {
    const dir = await tmp();
    const shell = prepareAgentShell(dir)!;
    expect(shell.rcfile).toBe(path.join(dir, 'bashrc'));
    for (const name of ['ssh-add', 'ssh-agent']) {
      const stat = await fs.stat(path.join(shell.stubs, name));
      expect(stat.mode & 0o111).not.toBe(0);
    }
  });

  it('writes nothing on Windows, and no start-up file when ~/.bashrc is wanted', async () => {
    const dir = await tmp();
    expect(prepareAgentShell(dir, { platform: 'win32' })).toBeUndefined();
    expect(prepareAgentShell(dir, { userBashrc: true })?.rcfile).toBeUndefined();
  });

  it("does not read ~/.bashrc in an agent's terminal, whatever shell the page names", async () => {
    const home = await tmp();
    await fs.writeFile(path.join(home, '.bashrc'), 'echo BASHRC_PERSO_LU\nssh-add\n');
    const manager = new TerminalManager({
      agentShell: prepareAgentShell(await tmp()),
      shells: [{ id: 'bash', label: 'bash', file: '/bin/bash' }],
    });
    managers.push(manager);
    const terminal = manager.create({ shell: 'bash', cwd: home }, { HOME: home }, { agent: true });
    manager.write(terminal.id, 'echo ssh-add est $(command -v ssh-add); echo FIN_$((1+1))\n');
    const out = await output(manager, terminal.id, 'FIN_2');
    expect(out).not.toContain('BASHRC_PERSO_LU');
    expect(out).toMatch(/ssh-add est \S*polyagent-agentshell-\S*\/stubs\/ssh-add/);
  });

  it('still reads ~/.bashrc in a terminal that is not an agent', async () => {
    const home = await tmp();
    await fs.writeFile(path.join(home, '.bashrc'), 'echo BASHRC_PERSO_LU\n');
    const manager = new TerminalManager({
      agentShell: prepareAgentShell(await tmp()),
      shells: [{ id: 'bash', label: 'bash', file: '/bin/bash' }],
      shell: '/bin/bash',
    });
    managers.push(manager);
    const terminal = manager.create({ cwd: home }, { HOME: home });
    expect(await output(manager, terminal.id, 'BASHRC_PERSO_LU')).toContain('BASHRC_PERSO_LU');
  });
});
