import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import {
  coolEngine,
  noteUsage,
  nearLimitUntil,
  quotaThresholdPercent,
  setQuotaThreshold,
  nearLimit,
  warmEngine,
  engineCooledUntil,
  limitReached,
  limitResetAt,
  resetCooledEngines,
  codexLogin,
  codexProfile,
  codexProfileName,
  engineOfCommand,
  typedLine,
  engineStates,
  tomlString,
} from '../src/moteurs.js';
import { resumeCommand } from '../src/resume.js';
import { clearCommand } from '../src/couts.js';
import { opencodeConfig, opencodeLogins } from '../src/moteurs.js';
import { ActivityWatcher } from '../src/activity.js';
import { Settings } from '../src/settings.js';
import { refreshCodexUsage } from '../src/quota-codex.js';

const NOTIFY = fileURLToPath(new URL('../mcp/codex-notify.mjs', import.meta.url));

let tmp: string;
beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'moteurs-'));
});
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('engines (ADR-0068)', () => {
  it('tells the engine of a command', () => {
    expect(engineOfCommand('codex --model gpt-5 --profile x')).toBe('codex');
    expect(engineOfCommand('claude --model opus')).toBe('claude');
    // Codex keeps a long line typed at once in its input box: sent as a bracketed paste.
    expect(typedLine('codex --profile x', 'Bonjour')).toEqual({
      text: '\x1b[200~Bonjour\x1b[201~',
      delayMs: 300,
    });
    expect(typedLine('claude --model opus', 'Bonjour')).toEqual({ text: 'Bonjour', delayMs: 150 });
    expect(engineOfCommand('aider')).toBeUndefined();
    expect(engineOfCommand(undefined)).toBeUndefined();
  });

  it('reads how Codex is signed in, never its tokens', async () => {
    expect(await codexLogin(tmp)).toBeUndefined();
    const file = path.join(tmp, 'auth.json');
    await fs.writeFile(file, JSON.stringify({ auth_mode: 'chatgpt', tokens: { id_token: 'x' } }));
    expect(await codexLogin(tmp)).toBe('chatgpt');
    await fs.writeFile(file, JSON.stringify({ OPENAI_API_KEY: 'sk-x' }));
    expect(await codexLogin(tmp)).toBe('apikey');
    await fs.writeFile(file, '{ en cours');
    expect(await codexLogin(tmp)).toBeUndefined();
  });

  it('says which engines are installed and ready', async () => {
    await fs.writeFile(path.join(tmp, 'auth.json'), JSON.stringify({ auth_mode: 'chatgpt' }));
    const states = await engineStates({ hasProgram: async () => true, codexHome: tmp });
    expect(states.find((s) => s.id === 'codex')).toMatchObject({
      installed: true,
      ready: true,
      login: 'connecté par ton abonnement ChatGPT',
    });
    const none = await engineStates({ hasProgram: async (p) => p === 'claude', codexHome: tmp });
    expect(none.map((s) => [s.id, s.ready])).toEqual([
      ['claude', true],
      ['codex', false],
      ['opencode', false],
    ]);
  });

  it('writes a Codex profile with the IDE tools, the notice and Windows paths escaped', () => {
    const toml = codexProfile({
      notify: { node: 'C:\\node\\node.exe', script: 'D:\\p\\notify.mjs', url: 'http://h/etat' },
      polyagent: {
        node: 'C:\\node\\node.exe',
        script: 'D:\\p\\mcp.mjs',
        env: { POLYAGENT_AGENT: 'dev-1', POLYAGENT_URL: 'http://127.0.0.1:4000' },
      },
      worktree: 'D:\\data\\agents\\dev-1',
      writable: ['D:\\projet\\.git'],
    });
    expect(toml).toContain(
      'notify = ["C:\\\\node\\\\node.exe", "D:\\\\p\\\\notify.mjs", "http://h/etat"]',
    );
    expect(toml).toContain('[projects."D:\\\\data\\\\agents\\\\dev-1"]\ntrust_level = "trusted"');
    expect(toml).toContain('writable_roots = ["D:\\\\projet\\\\.git"]');
    expect(toml).toContain('[mcp_servers.polyagent]\ncommand = "C:\\\\node\\\\node.exe"');
    expect(toml).toContain('POLYAGENT_AGENT = "dev-1"');
    // The conversation stays in the terminal's history, with its scroll bar.
    expect(toml).toContain('[tui]\nalternate_screen = "never"');
    // Its tools run without asking, in the server's section (before its env).
    expect(toml).toContain(
      'default_tools_approval_mode = "approve"\n\n[mcp_servers.polyagent.env]',
    );
    expect(tomlString('a "b"\nc')).toBe('"a \\"b\\"\\nc"');
  });

  it('names one profile per project and agent', () => {
    const a = codexProfileName('/data/projet-a/state', 'dev');
    expect(a).toMatch(/^polyagent-[0-9a-f]{8}-dev$/);
    expect(codexProfileName('/data/projet-a/state', 'dev')).toBe(a);
    expect(codexProfileName('/data/projet-b/state', 'dev')).not.toBe(a);
  });

  it('resumes Codex in its last session, Claude Code in its last conversation', () => {
    expect(resumeCommand('codex --profile p', true)).toBe('codex resume --last --profile p');
    expect(resumeCommand('claude --model opus', true)).toBe('claude --continue --model opus');
    expect(resumeCommand('codex --profile p', false)).toBe('codex --profile p');
  });

  it('keeps the engines of each role, preferred first', async () => {
    const file = path.join(tmp, 'reglages.json');
    const settings = new Settings(file);
    await settings.load();
    await settings.setEngines({ role: 'dev-front', engines: ['codex', 'claude', 'codex'] });
    expect(settings.enginesForRole('dev-front')).toEqual(['codex', 'claude']);
    await expect(
      settings.setEngines({ role: 'dev-front', engines: ['gpt' as 'codex'] }),
    ).rejects.toThrow(/IA inconnue/);
    const again = new Settings(file);
    await again.load();
    expect(again.enginesForRole('dev-front')).toEqual(['codex', 'claude']);
    await again.setEngines({ role: 'dev-front', engines: [] });
    expect(again.enginesForRole('dev-front')).toEqual([]);
  });
});

describe('Codex subscription readings', () => {
  it('reads recent usage, ignores another product and tolerates a partial last line', async () => {
    const now = new Date(2026, 11, 22, 18).getTime();
    const dir = path.join(tmp, 'sessions', '2026', '12', '22');
    await fs.mkdir(dir, { recursive: true });
    const resets_at = now / 1000 + 300;
    const event = (id: string, used: number) =>
      JSON.stringify({
        type: 'event_msg',
        payload: {
          type: 'token_count',
          rate_limits: {
            limit_id: id,
            primary: { window_minutes: 300, used_percent: used, resets_at },
            secondary: { window_minutes: 10080, used_percent: 14, resets_at },
          },
        },
      });
    await fs.writeFile(
      path.join(dir, 'rollout-1.jsonl'),
      [event('codex', 94), event('other', 100), '{"type":"token_count"'].join('\n'),
    );
    resetCooledEngines();
    await refreshCodexUsage(tmp, now);
    expect(nearLimit('codex', now)).toBe(true);
    expect(nearLimit('claude', now)).toBe(false);
    expect(engineCooledUntil('codex', now)).toBeUndefined();
    expect(nearLimit('codex', resets_at * 1000)).toBe(false);
    resetCooledEngines();
  });
});

describe('Claude subscription readings', () => {
  it('only sends the usage window, forwards the custom status input and ignores context usage', async () => {
    const script = fileURLToPath(new URL('../mcp/claude-usage.mjs', import.meta.url));
    const received: unknown[] = [];
    const server = http.createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      received.push(JSON.parse(body));
      res.writeHead(204).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const run = (input: string) =>
      new Promise<string>((resolve, reject) => {
        const proc = execFile(
          process.execPath,
          [script, `http://127.0.0.1:${port}/etat`, '--forward'],
          (err, stdout) => (err ? reject(err) : resolve(stdout)),
        );
        proc.stdin!.end(input);
      });
    try {
      const input = JSON.stringify({
        session_id: 'private',
        context_window: { used_percentage: 99 },
        rate_limits: {
          five_hour: { used_percentage: 88, resets_at: 1800000000 },
          seven_day: { used_percentage: 92, resets_at: 1800000100, extra: 'private' },
        },
      });
      expect(await run(input)).toBe(input);
      expect(await run('bad json')).toBe('bad json');
      expect(received).toEqual([
        {
          hook_event_name: 'ClaudeUsage',
          window: 'seven_day',
          used_percentage: 92,
          resets_at: 1800000100,
        },
      ]);
    } finally {
      server.close();
    }
  });
});

describe('end of a Codex turn', () => {
  it('stops the agent at once with its last message, the terminal still telling its work', () => {
    const states: string[] = [];
    const watcher = new ActivityWatcher((s) => states.push(s.state), { quietMs: 60_000 });
    watcher.feed('• Working (3s • esc to interrupt)');
    expect(watcher.state.state).toBe('working');
    watcher.hook({
      hook_event_name: 'TurnEnd',
      last_assistant_message: 'Intro\n\nFini : build vert.',
    });
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(watcher.state).toMatchObject({ state: 'idle', last: 'Fini : build vert.' });
        // Not hooked: the next output of the terminal is work again.
        expect(watcher.fromHooks).toBe(false);
        watcher.feed('• Working (1s)');
        expect(watcher.state.state).toBe('working');
        watcher.stop();
        resolve();
      }, 500),
    );
  });

  it('posts the turn Codex gives to the IDE, and never fails', async () => {
    const bodies: unknown[] = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        bodies.push(JSON.parse(body));
        res.writeHead(204).end();
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address() as { port: number };
    const run = promisify(execFile);
    try {
      const turn = JSON.stringify({
        type: 'agent-turn-complete',
        'last-assistant-message': 'Fait.',
      });
      await run(process.execPath, [NOTIFY, `http://127.0.0.1:${port}/api/agents/a/etat`, turn]);
      expect(bodies).toEqual([{ hook_event_name: 'TurnEnd', last_assistant_message: 'Fait.' }]);
      // A server gone, or a payload it does not know: Codex goes on.
      await run(process.execPath, [NOTIFY, 'http://127.0.0.1:1/etat', turn]);
      await run(process.execPath, [NOTIFY, `http://127.0.0.1:${port}/x`, 'pas du json']);
      expect(bodies).toHaveLength(1);
    } finally {
      server.close();
    }
  });
});

describe('usage limits (ADR-0068)', () => {
  // Monday 15 December 2026, 10:00 local time.
  const now = new Date(2026, 11, 15, 10, 0, 0);

  it('reads the limit messages of Claude Code and Codex, never a warning', () => {
    for (const text of [
      'Claude usage limit reached. Your limit will reset at 3pm (Europe/Paris).',
      '  5-hour limit reached ∙ resets 3pm',
      "You've hit your session limit · resets 2:30pm",
      'Weekly limit reached ∙ resets Dec 18, 9am',
      "■ You've hit your usage limit. Upgrade to Pro (https://openai.com/chatgpt/pricing) or try again in 2 hours 5 minutes.",
    ]) {
      expect(limitReached('claude', `bla\n${text}\n> `, now), text).toBeDefined();
    }
    for (const text of [
      'Approaching usage limit · resets 3pm',
      'API Error: 429 rate_limit_error',
      'const limit = 10; // reached',
    ]) {
      expect(limitReached('claude', text, now), text).toBeUndefined();
    }
  });

  it('recognises the 5-hour refusal seen on 22 December and reads its reset', () => {
    const incident = new Date(2026, 11, 22, 18, 0, 4);
    expect(
      limitReached(
        'claude',
        "You've hit your 5-hour limit · resets 6:40pm (Europe/Paris)",
        incident,
      )?.resetAt,
    ).toBe(new Date(2026, 11, 22, 18, 40).getTime());
  });

  it('keeps an engine from the threshold chosen by the person', () => {
    resetCooledEngines();
    const t = now.getTime();
    const end = t / 1000 + 300;
    setQuotaThreshold(80);
    expect(quotaThresholdPercent()).toBe(80);
    expect(noteUsage('claude', 300, 79, end, t)).toBe(false);
    expect(noteUsage('claude', 300, 80, end, t)).toBe(true);
    expect(nearLimitUntil('claude', t)).toBe(end * 1000);
    expect(nearLimitUntil('claude', end * 1000)).toBeUndefined();
    setQuotaThreshold(30);
    expect(quotaThresholdPercent()).toBe(90);
    resetCooledEngines();
  });

  it('reserves the last 10% of either subscription window, never a stale or malformed reading', () => {
    resetCooledEngines();
    const t = now.getTime();
    const end = t / 1000 + 300;
    expect(noteUsage('claude', 300, 89.99, end, t)).toBe(false);
    expect(noteUsage('claude', 300, 91, t / 1000, t)).toBe(false);
    expect(noteUsage('claude', 300, 92, end * 1000, t)).toBe(false);
    expect(noteUsage('claude', 300, 101, end, t)).toBe(false);
    expect(noteUsage('claude', 'unknown', 99, end, t)).toBe(false);
    expect(nearLimit('claude', t)).toBe(false);
    expect(noteUsage('claude', 300, 90, end, t)).toBe(true);
    expect(nearLimit('claude', t)).toBe(true);
    expect(engineCooledUntil('claude', t)).toBeUndefined();
    expect(noteUsage('claude', 10080, 96, end + 86400, t)).toBe(false);
    expect(nearLimit('claude', end * 1000)).toBe(true);
    expect(nearLimit('claude', (end + 86400) * 1000)).toBe(false);
    resetCooledEngines();
  });

  it('tells when the limit resets, else tries again in an hour', () => {
    const at = (h: number, m = 0, d = 15, mo = 11) => new Date(2026, mo, d, h, m).getTime();
    expect(limitResetAt('resets 3pm', now)).toBe(at(15));
    expect(limitResetAt('Your limit will reset at 3:30pm (Europe/Paris)', now)).toBe(at(15, 30));
    expect(limitResetAt('resets 9am', now)).toBe(at(9, 0, 16));
    expect(limitResetAt('resets Dec 18, 9am', now)).toBe(at(9, 0, 18));
    expect(limitResetAt('try again at 3:05 PM.', now)).toBe(at(15, 5));
    expect(limitResetAt('try again in 2 days 3 hours 5 minutes.', now)).toBe(
      now.getTime() + ((2 * 24 + 3) * 60 + 5) * 60_000,
    );
    expect(limitReached('codex', "You've hit your usage limit.", now)?.resetAt).toBe(
      now.getTime() + 3_600_000,
    );
  });

  it('keeps an engine out of quota until its limit resets', () => {
    resetCooledEngines();
    coolEngine('claude', 2000);
    expect(engineCooledUntil('claude', 1000)).toBe(2000);
    expect(engineCooledUntil('codex', 1000)).toBeUndefined();
    expect(engineCooledUntil('claude', 2000)).toBeUndefined();
    // Chosen again by hand: no longer out of quota.
    coolEngine('claude', Date.now() + 60_000);
    warmEngine('claude');
    expect(engineCooledUntil('claude')).toBeUndefined();
    resetCooledEngines();
  });
});

describe('OpenCode (ADR-0068, step 4)', () => {
  it('is ready once installed, and says which providers it is signed in to, not their keys', async () => {
    const data = path.join(tmp, 'opencode');
    expect(await opencodeLogins(data)).toEqual([]);
    await fs.mkdir(data, { recursive: true });
    await fs.writeFile(
      path.join(data, 'auth.json'),
      JSON.stringify({
        openai: { type: 'oauth', refresh: 'x' },
        anthropic: { type: 'api', key: 'k' },
      }),
    );
    expect(await opencodeLogins(data)).toEqual(['anthropic', 'openai']);
    const states = await engineStates({ hasProgram: async () => true, opencodeData: data });
    const opencode = states.find((s) => s.id === 'opencode');
    expect(opencode).toMatchObject({ ready: true, login: 'connecté à anthropic, openai' });
    expect(JSON.stringify(opencode)).not.toContain('"k"');
  });

  it("gets Polyagent's MCP server from its own configuration", () => {
    const config = JSON.parse(
      opencodeConfig({
        node: 'C:\\node.exe',
        script: 'D:\\mcp.mjs',
        env: { POLYAGENT_AGENT: 'dev' },
      }),
    ) as { mcp: { polyagent: unknown } };
    expect(config.mcp.polyagent).toEqual({
      type: 'local',
      command: ['C:\\node.exe', 'D:\\mcp.mjs'],
      environment: { POLYAGENT_AGENT: 'dev' },
      enabled: true,
    });
  });

  it('continues its last session, empties its context with /new, tells a spent quota', () => {
    expect(engineOfCommand('opencode --model openai/gpt-5')).toBe('opencode');
    expect(resumeCommand('opencode --model x/y', true)).toBe('opencode --continue --model x/y');
    expect(clearCommand('opencode')).toBe('/new');
    expect(
      limitReached('opencode', 'Error: You exceeded your current quota, please check your plan'),
    ).toBeDefined();
  });
});
