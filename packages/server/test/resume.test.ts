import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  canResumeDirectionCodex,
  claudeHome,
  hasClaudeConversation,
  hasCodexSession,
  resumeCommand,
  switchConversations,
} from '../src/resume.js';

let home: string;

beforeEach(async () => {
  home = await fs.mkdtemp(path.join(os.tmpdir(), 'claude-home-'));
});

afterEach(async () => {
  await fs.rm(home, { recursive: true, force: true });
});

describe('resuming Claude Code', () => {
  it('finds a conversation kept for a folder, whatever the case of its name', async () => {
    const cwd = path.resolve('/projets/Mon_App/.workspaces/agent-1');
    expect(await hasClaudeConversation(cwd, home)).toBe(false);
    // Claude includes the drive letter on Windows (D--PROJETS…), just a dash on Unix.
    const prefix = path.parse(cwd).root.replace(/[^a-zA-Z0-9]/g, '-');
    const folder = path.join(home, 'projects', prefix + 'PROJETS-Mon-App--workspaces-agent-1');
    await fs.mkdir(folder, { recursive: true });
    expect(await hasClaudeConversation(cwd, home)).toBe(false);
    await fs.writeFile(path.join(folder, 'a.jsonl'), '{}\n');
    expect(await hasClaudeConversation(cwd, home)).toBe(true);
    expect(await hasClaudeConversation(path.resolve('/projets/autre'), home)).toBe(false);
  });

  it('finds a Codex session kept for a folder, by the cwd of its first line', async () => {
    const cwd = path.resolve('/projets/Mon_App/.workspaces/chef-de-projet');
    // No session: `codex resume --last` would open an empty one, the agent is briefed afresh.
    expect(await hasCodexSession(cwd, home)).toBe(false);
    const day = path.join(home, 'sessions', '2026', '12', '17');
    await fs.mkdir(day, { recursive: true });
    const meta = (dir: string) =>
      JSON.stringify({ type: 'session_meta', payload: { id: 'x', cwd: dir } }) + '\n';
    await fs.writeFile(path.join(day, 'rollout-a.jsonl'), meta(path.resolve('/projets/autre')));
    expect(await hasCodexSession(cwd, home)).toBe(false);
    await fs.writeFile(path.join(day, 'rollout-b.jsonl'), meta(cwd.toUpperCase()));
    expect(await hasCodexSession(cwd, home)).toBe(true);
  });

  it('never resumes another project in the shared Codex director worktree', async () => {
    const cwd = path.resolve('/direction/directeur');
    const day = path.join(home, 'sessions', '2026', '12', '23');
    const check = (project: string) =>
      canResumeDirectionCodex(cwd, home, path.join(home, 'archive'), project);
    await fs.mkdir(day, { recursive: true });
    const session = (name: string) =>
      fs.writeFile(path.join(day, name + '.jsonl'), JSON.stringify({ payload: { cwd } }));
    await session('a');
    expect(await check('/ancien/site')).toBe(false);
    await session('b');
    expect(await check('/ancien/site')).toBe(true);
    expect(await check('/nouveau/site')).toBe(false);
    expect(await check('/nouveau/site')).toBe(false);
    await session('c');
    expect(await check('/nouveau/site')).toBe(true);
    expect(await check('/ancien/site')).toBe(false);
  });

  it('adds --continue to Claude Code, `resume --last` to Codex (ADR-0068), nothing to others', () => {
    expect(resumeCommand('claude --model opus --mcp-config "x.json"', true)).toBe(
      'claude --continue --model opus --mcp-config "x.json"',
    );
    expect(resumeCommand('claude --model opus', false)).toBe('claude --model opus');
    expect(resumeCommand('codex --model o3', true)).toBe('codex resume --last --model o3');
    expect(resumeCommand('aider --model x', true)).toBe('aider --model x');
  });

  it('reads CLAUDE_CONFIG_DIR, or ~/.claude', () => {
    expect(claudeHome({ CLAUDE_CONFIG_DIR: '/ailleurs' })).toBe('/ailleurs');
    expect(claudeHome({})).toBe(path.join(os.homedir(), '.claude'));
  });

  it('keeps the conversations of an agent of the Direction tab by project', async () => {
    const cwd = path.resolve('/polyagent/direction/agents/directeur');
    const folder = path.join(home, 'projects', path.resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-'));
    const archive = path.join(home, 'archive');
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(folder, 'ancienne.jsonl'), 'monprojet');
    // A conversation from before: of no known project, kept aside.
    expect(await switchConversations(cwd, home, archive, 'autre_projet')).toBe(true);
    expect(await hasClaudeConversation(cwd, home)).toBe(false);
    expect(await fs.readFile(path.join(archive, 'sans-projet', 'ancienne.jsonl'), 'utf8')).toBe(
      'monprojet',
    );
    expect(await switchConversations(cwd, home, archive, 'autre_projet')).toBe(false);
    await fs.writeFile(path.join(folder, 'autre.jsonl'), 'autre');
    // Another project: a new conversation, then back to the first one.
    expect(await switchConversations(cwd, home, archive, 'mon_projet')).toBe(true);
    expect(await hasClaudeConversation(cwd, home)).toBe(false);
    await fs.writeFile(path.join(folder, 'monprojet.jsonl'), 'monprojet 2');
    expect(await switchConversations(cwd, home, archive, 'autre_projet')).toBe(true);
    expect(await fs.readdir(folder)).toEqual(['autre.jsonl']);
    expect(await fs.readdir(path.join(archive, 'mon_projet'))).toEqual(['monprojet.jsonl']);
  });
});
