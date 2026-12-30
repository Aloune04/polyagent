import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Orchestrator } from '../src/agents.js';
import { findProgram, toolConfigs } from '../src/outils.js';
import { parseRole } from '../src/roles.js';
import { TerminalManager } from '../src/terminals.js';
import { WorkspaceManager } from '../src/workspace.js';

const TEMPLATE = fileURLToPath(new URL('../../../templates/demo-app', import.meta.url));
const FAKE_BUILD = fileURLToPath(new URL('./fixtures-build.mjs', import.meta.url));

let root: string;
let terminals: TerminalManager | undefined;
let orchestrator: Orchestrator | undefined;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-'));
});

afterEach(async () => {
  await orchestrator?.close();
  terminals?.killAll();
  orchestrator = undefined;
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('the free MCP servers of the roles', () => {
  it('reads OpenLegi services, servers of the list and skills from the role file', () => {
    const role = parseRole(
      'x',
      '---\nnom: X\nmcp: legifrance, context7, inconnu, playwright\nskills: verifier-citations-juridiques, ../x\n---\n',
      'projet',
    );
    expect(role.mcp).toEqual(['legifrance']);
    expect(role.mcpTools).toEqual(['context7', 'playwright']);
    expect(role.skills).toEqual(['verifier-citations-juridiques']);
  });

  it('writes each server for Claude Code, pinned, with cmd /c for npx on Windows', async () => {
    const has = async (name: string) => name === 'npx';
    const linux = await toolConfigs(['playwright', 'arxiv', 'exa', 'context7', 'nope'], {
      platform: 'linux',
      env: { EXA_API_KEY: 'cle-exa' },
      hasProgram: has,
    });
    expect(linux.servers).toEqual({
      playwright: {
        type: 'stdio',
        command: 'npx',
        args: ['-y', '@playwright/mcp@0.0.83', '--headless', '--isolated'],
      },
      exa: { type: 'http', url: 'https://mcp.exa.ai/mcp?exaApiKey=cle-exa' },
      context7: { type: 'http', url: 'https://mcp.context7.com/mcp' },
    });
    expect(linux.missing.map((m) => m.tool.id)).toEqual(['arxiv']);
    expect(linux.missing[0].install).toContain('uv');

    const windows = await toolConfigs(['playwright', 'context7'], {
      platform: 'win32',
      env: { CONTEXT7_API_KEY: 'cle-c7' },
      hasProgram: has,
    });
    expect(windows.servers.playwright).toEqual({
      type: 'stdio',
      command: 'cmd',
      args: ['/c', 'npx', '-y', '@playwright/mcp@0.0.83', '--headless', '--isolated'],
    });
    expect(windows.servers.context7).toEqual({
      type: 'http',
      url: 'https://mcp.context7.com/mcp',
      headers: { Authorization: 'Bearer cle-c7' },
    });
  });

  it('finds a program in the PATH, with the extensions of Windows', async () => {
    const bin = path.join(root, 'bin');
    await fs.mkdir(bin);
    await fs.writeFile(path.join(bin, 'uvx.EXE'), '');
    expect(await findProgram('uvx', { PATH: bin, PATHEXT: '.COM;.EXE' }, 'win32')).toBe(true);
    expect(await findProgram('npx', { PATH: bin, PATHEXT: '.COM;.EXE' }, 'win32')).toBe(false);
  });

  it('gives each role its servers and skills, tells the agent how to use them', async () => {
    terminals = new TerminalManager({ shell: 'bash' });
    const workspace = new WorkspaceManager({ root, template: TEMPLATE, install: false });
    orchestrator = new Orchestrator(workspace, terminals, {
      buildCommand: { cmd: process.execPath, args: [FAKE_BUILD] },
      watch: false,
      readyTimeoutMs: 1000,
      apiUrl: 'http://127.0.0.1:4999',
      hasProgram: async (name) => name === 'npx',
    });
    await orchestrator.init();

    const front = await orchestrator.create({ name: 'Front', role: 'dev-front', wait: false });
    const config = path.join(workspace.statePath, 'mcp', 'front.json');
    expect(front.command).toBe(
      `claude --model sonnet --mcp-config "${config}" --allowedTools mcp__polyagent mcp__context7 mcp__playwright mcp__chrome-devtools --settings "${path.join(workspace.statePath, 'hooks', 'front.json')}"`,
    );
    const brief = await fs.readFile(path.join(front.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(brief).toContain('## Tes outils');
    // A developer codes against the business reference, and does not settle a disagreement alone.
    expect(brief).toContain('## Le référentiel métier du projet');
    expect(brief).toContain('« Désaccord : »');
    expect(brief).toContain('http://127.0.0.1:4999/live/front/');
    expect(brief).toContain('- **Playwright** (`mcp__playwright`)');

    // arXiv needs uv: left out, and the agent is told.
    const critic = await orchestrator.create({ name: 'Critique', role: 'critique', wait: false });
    expect(critic.command).toBe(
      `claude --model opus --mcp-config "${path.join(workspace.statePath, 'mcp', 'critique.json')}" --allowedTools mcp__polyagent --settings "${path.join(workspace.statePath, 'hooks', 'critique.json')}"`,
    );
    const said = await fs.readFile(path.join(critic.worktreePath, '.polyagent/agent.md'), 'utf8');
    expect(said).toContain('Indisponibles sur ce PC : arXiv (il faut uv');

    // The legal team gets the skill that checks its citations, out of git.
    const dpo = await orchestrator.create({ name: 'DPO', role: 'dpo', wait: false });
    const skill = path.join(
      dpo.worktreePath,
      '.claude/skills/verifier-citations-juridiques/SKILL.md',
    );
    expect(await fs.readFile(skill, 'utf8')).toContain('name: verifier-citations-juridiques');
    expect(await workspace.changedFiles(dpo.worktreePath)).toEqual([]);

    // The settings list the servers, the roles using them, the plugins to install.
    const { tools, plugins } = await orchestrator.tools();
    expect(tools.find((t) => t.id === 'playwright')).toMatchObject({
      available: true,
      roles: expect.arrayContaining(['Développeur front', 'Testeur']),
    });
    expect(tools.find((t) => t.id === 'arxiv')).toMatchObject({ available: false });
    expect(plugins.map((p) => p.id)).toContain('code-review');
  }, 30_000);
});
