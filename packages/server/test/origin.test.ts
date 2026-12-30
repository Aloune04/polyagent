import { afterEach, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createApp, type App } from '../src/app.js';
import { TerminalManager } from '../src/terminals.js';

let app: App | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function start(listenHost?: string): Promise<string> {
  app = createApp({ terminals: new TerminalManager({ shell: 'bash' }), listenHost });
  await new Promise<void>((resolve) => app!.server.listen(0, '127.0.0.1', resolve));
  return `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
}

/** A POST like the one a web page can send to any address without asking (no preflight). */
function post(host: string, headers: Record<string, string>) {
  return fetch(`http://${host}/api/terminals`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', ...headers },
    body: JSON.stringify({ cols: 80, rows: 24 }),
  });
}

/** A request with any Host header, which fetch does not let one choose. */
function request(
  host: string,
  method: string,
  path: string,
  headers: Record<string, string>,
  body?: string,
): Promise<number> {
  const [hostname, port] = host.split(':');
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, method, path, headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end(body);
  });
}

function upgrade(url: string, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.on('open', () => {
      ws.close();
      resolve(101);
    });
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    ws.on('error', () => resolve(0));
  });
}

describe('origin of the requests', () => {
  it('refuses a request sent by another site', async () => {
    const host = await start();
    const res = await post(host, { Origin: 'https://site-malveillant.example' });
    expect(res.status).toBe(403);
    expect(app!.terminals.list()).toHaveLength(0);
  });

  it('refuses a sandboxed or local file page (Origin: null)', async () => {
    const host = await start();
    expect((await post(host, { Origin: 'null' })).status).toBe(403);
  });

  it('refuses another local server, such as an agent preview', async () => {
    const host = await start();
    expect((await post(host, { Origin: 'http://localhost:5300' })).status).toBe(403);
  });

  it('accepts the page of Polyagent, and the tools without a browser', async () => {
    const host = await start();
    expect((await post(host, { Origin: `http://${host}` })).status).toBe(201);
    expect((await post(host, {})).status).toBe(201);
  });

  it('accepts the page served by the development client (Vite proxy keeps its Host)', async () => {
    const host = await start();
    const status = await request(
      host,
      'POST',
      '/api/terminals',
      {
        Origin: 'http://localhost:5173',
        Host: 'localhost:5173',
        'Content-Type': 'application/json',
      },
      JSON.stringify({ cols: 80, rows: 24 }),
    );
    expect(status).toBe(201);
  });

  it('refuses a name that is not this machine (DNS rebinding)', async () => {
    const host = await start();
    const headers = { Host: 'rebind.site-malveillant.example' };
    expect(await request(host, 'GET', '/api/health', headers)).toBe(403);
    expect((await fetch(`http://${host}/api/health`)).status).toBe(200);
  });

  it('accepts the addresses of the PC when the server is opened to the network', async () => {
    app = createApp({
      terminals: new TerminalManager({ shell: 'bash' }),
      listenHost: '0.0.0.0',
      networkNames: ['192.168.1.20'],
    });
    await new Promise<void>((resolve) => app!.server.listen(0, '127.0.0.1', resolve));
    const host = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    expect(await request(host, 'GET', '/api/health', { Host: '192.168.1.20:4000' })).toBe(200);
    expect(await request(host, 'GET', '/api/health', { Host: 'rebind.example:4000' })).toBe(403);
  });

  it('refuses a terminal or events socket opened by another site', async () => {
    const host = await start();
    const { id } = app!.terminals.create();
    const evil = { Origin: 'https://site-malveillant.example' };
    expect(await upgrade(`ws://${host}/ws/terminals/${id}`, evil)).toBe(403);
    expect(await upgrade(`ws://${host}/ws/terminals/${id}`, { Origin: `http://${host}` })).toBe(
      101,
    );
  });
});
