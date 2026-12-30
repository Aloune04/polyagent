import { spawn } from 'node:child_process';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { hookSettings } from '../src/agents.js';

describe('hooks of Claude Code (ADR-0048)', () => {
  it('posts the start of a session, silent and without ever failing Claude Code', async () => {
    const script = fileURLToPath(new URL('../mcp/claude-start.mjs', import.meta.url));
    const got: unknown[] = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk: Buffer) => (raw += chunk.toString()));
      req.on('end', () => {
        got.push(JSON.parse(raw));
        res.writeHead(204).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/etat`;
    const run = (to: string, input: string) =>
      new Promise<{ code: number | null; out: string }>((resolve) => {
        const child = spawn(process.execPath, [script, to]);
        let out = '';
        child.stdout.on('data', (d: Buffer) => (out += d.toString()));
        child.stderr.on('data', (d: Buffer) => (out += d.toString()));
        child.on('close', (code) => resolve({ code, out }));
        child.stdin.end(input);
      });
    expect(await run(url, '{"source":"clear","session_id":"x"}')).toEqual({ code: 0, out: '' });
    expect(got).toEqual([{ hook_event_name: 'SessionStart', source: 'clear' }]);
    expect(await run(url, 'pas du JSON')).toEqual({ code: 0, out: '' });
    await new Promise((resolve) => server.close(resolve));
    expect(await run(url, '{"source":"startup"}')).toEqual({ code: 0, out: '' });
  });

  it('posts every event to the agent address of the IDE, without blocking the AI', () => {
    const settings = hookSettings('http://127.0.0.1:4000/', 'dev-front', {
      projectId: 'mon projet',
    });
    // The start of a session takes no HTTP hook: a script run without a shell posts it (ADR-0091).
    const { SessionStart, ...others } = settings.hooks as Record<string, never[]>;
    expect(SessionStart).toEqual([
      {
        hooks: [
          {
            type: 'command',
            command: expect.stringMatching(/node/),
            args: [
              expect.stringMatching(/\/mcp\/claude-start\.mjs$/),
              'http://127.0.0.1:4000/api/agents/dev-front/etat?projet=mon%20projet',
            ],
            timeout: 3,
          },
        ],
      },
    ]);
    expect(Object.keys(others)).toEqual([
      'UserPromptSubmit',
      'PreToolUse',
      'PostToolUse',
      'Notification',
      'Stop',
      'StopFailure',
    ]);
    for (const groups of Object.values(others)) {
      expect(groups).toEqual([
        {
          hooks: [
            {
              type: 'http',
              url: 'http://127.0.0.1:4000/api/agents/dev-front/etat?projet=mon%20projet',
              timeout: 2,
            },
          ],
        },
      ]);
    }
    expect(hookSettings('http://127.0.0.1:4000', 'a').hooks.Stop).toEqual([
      { hooks: [{ type: 'http', url: 'http://127.0.0.1:4000/api/agents/a/etat', timeout: 2 }] },
    ]);
  });
});
