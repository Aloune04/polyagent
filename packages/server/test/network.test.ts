import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import type { DevicesResponse, PairingResponse } from '@multi-ide/shared';
import { createApp, type App } from '../src/app.js';
import { PushService, THIS_PC } from '../src/push.js';
import { deviceCookie, Devices, networkAddresses } from '../src/devices.js';
import { TerminalManager } from '../src/terminals.js';

// A request from "the network" must come from another address than 127.0.0.1: the machine's
// own network address does (none in some sandboxes: then these tests are skipped).
const [lan] = networkAddresses().filter((a) => !a.includes(':'));

let app: App | undefined;
let dir: string;
let devices: Devices;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-appareils-'));
  devices = new Devices(path.join(dir, 'appareils.json'));
  await devices.load();
});

afterEach(async () => {
  await app?.close();
  app = undefined;
  await fs.rm(dir, { recursive: true, force: true });
});

async function start(listenHost = '0.0.0.0'): Promise<number> {
  app = createApp({
    terminals: new TerminalManager({ shell: 'bash' }),
    listenHost,
    networkNames: lan ? [lan] : [],
    devices,
  });
  await new Promise<void>((resolve) => app!.server.listen(0, listenHost, resolve));
  return (app.server.address() as AddressInfo).port;
}

/** A request with any headers, from the given address of the server. */
function request(
  hostname: string,
  port: number,
  method: string,
  pathname: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, method, path: pathname, headers }, (res) => {
      let data = '';
      res.on('data', (chunk: Buffer) => (data += chunk.toString('utf8')));
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: data }),
      );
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

/** Pairs a device from the network and answers its cookie. */
async function pair(port: number): Promise<string> {
  const pairing = JSON.parse(
    (await request('127.0.0.1', port, 'POST', '/api/appareils/appairage')).body,
  ) as PairingResponse;
  const code = new URL(pairing.url).searchParams.get('code')!;
  const res = await request(
    lan,
    port,
    'POST',
    '/appairer',
    {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: `http://${lan}:${port}`,
    },
    `code=${code}&nom=T%C3%A9l%C3%A9phone`,
  );
  expect(res.status).toBe(303);
  return String(res.headers['set-cookie']).split(';')[0];
}

describe('devices', () => {
  it('pairs once with a code, which expires', async () => {
    const { code } = devices.startPairing(1000);
    expect(await devices.pair(code, 'Vieux', 1000 + 6 * 60_000)).toBeUndefined();
    const fresh = devices.startPairing(2000);
    const token = await devices.pair(fresh.code, 'Téléphone', 3000);
    expect(token).toBeDefined();
    expect(await devices.pair(fresh.code, 'Encore', 3000)).toBeUndefined();
    // A check on the real clock would write the last use in the background, while the folder of
    // the test is removed (ENOTEMPTY): the clock of the test stays within the minute.
    expect(devices.check(token, 3000)?.name).toBe('Téléphone');
    expect(devices.check('autre', 3000)).toBeUndefined();
    // Only a hash of the token is written.
    const saved = await fs.readFile(devices.file, 'utf8');
    expect(saved).not.toContain(token!);
    const again = new Devices(devices.file);
    await again.load();
    expect(again.check(token, 3000)?.name).toBe('Téléphone');
  });

  it('names its cookie after the data folder, one per instance (ADR-0057)', () => {
    expect(devices.cookie).toMatch(/^polyagent_appareil_[0-9a-f]{8}$/);
    expect(deviceCookie(path.join(dir, 'appareils.json'))).toBe(devices.cookie);
    expect(deviceCookie(path.join(dir, 'autre', 'appareils.json'))).not.toBe(devices.cookie);
  });

  it('pairs with 6 digits typed by hand, a few tries only, and replaces the same phone', async () => {
    // The app of an iPhone's home screen cannot scan: the person types the 6 digits shown.
    const first = devices.startPairing(1000);
    expect(first.short).toMatch(/^\d{6}$/);
    const safari = await devices.pair(first.code, 'iPhone', 2000);
    const second = devices.startPairing(3000);
    const typed = `${second.short.slice(0, 3)} ${second.short.slice(3)}`;
    const app = await devices.pair(typed, 'iPhone', 4000);
    expect(app).toBeDefined();
    // The same phone listed once: the app replaces the earlier pairing under its name.
    expect(devices.list().map((d) => d.name)).toEqual(['iPhone']);
    expect(devices.check(app, 4000)?.name).toBe('iPhone');
    expect(devices.check(safari, 4000)).toBeUndefined();

    // Wrong digits: five tries, then the code is cancelled, even the right one.
    const third = devices.startPairing(5000);
    const wrong = third.short === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect(await devices.pair(wrong, 'X', 5000)).toBeUndefined();
    expect(await devices.pair(third.short, 'X', 5000)).toBeUndefined();
    expect(await devices.pair(third.code, 'X', 5000)).toBeUndefined();
  });

  it('keeps a code with a longer life valid for that long', async () => {
    const { code, expiresAt } = devices.startPairing(1000, 60 * 60_000);
    expect(expiresAt).toBe(1000 + 60 * 60_000);
    expect(await devices.pair(code, 'Navigateur', 1000 + 59 * 60_000)).toBeDefined();
  });
});

describe.skipIf(!lan)('Polyagent on the network (ADR-0033)', () => {
  it('serves the PC as before, and refuses a device that is not paired', async () => {
    const port = await start();
    expect((await request('127.0.0.1', port, 'GET', '/api/health')).status).toBe(200);
    expect((await request(lan, port, 'GET', '/api/health')).status).toBe(401);
    const page = await request(lan, port, 'GET', '/');
    expect(page.status).toBe(401);
    expect(page.body).toContain('pas appairé');
    expect(await upgrade(`ws://${lan}:${port}/ws/events`, {})).toBe(401);

    // The app of an iPhone's home screen: the page itself takes the 6 digits shown on the PC.
    expect(page.body).toContain('name="code" inputmode="numeric"');
    const pairing = JSON.parse(
      (await request('127.0.0.1', port, 'POST', '/api/appareils/appairage')).body,
    ) as PairingResponse;
    const paired = await request(
      lan,
      port,
      'POST',
      '/appairer',
      { 'Content-Type': 'application/x-www-form-urlencoded', Origin: `http://${lan}:${port}` },
      `code=${pairing.short.slice(0, 3)}+${pairing.short.slice(3)}&nom=`,
    );
    expect(paired.status).toBe(303);
    expect(String(paired.headers['set-cookie'])).toContain(`${devices.cookie}=`);
    expect(devices.list().map((d) => d.name)).toEqual(['Appareil']);
  });

  it('pairs a phone with the QR code, then lets it in until it is removed', async () => {
    const port = await start();
    const list = JSON.parse((await request('127.0.0.1', port, 'GET', '/api/appareils')).body);
    expect(list).toMatchObject({ network: true, addresses: [`http://${lan}:${port}`] });

    const pairing = JSON.parse(
      (await request('127.0.0.1', port, 'POST', '/api/appareils/appairage')).body,
    ) as PairingResponse;
    expect(pairing.url).toMatch(new RegExp(`^http://${lan}:${port}/appairer\\?code=[0-9a-f]{32}$`));
    expect(pairing.qr).toContain('<svg');
    const form = await request(
      lan,
      port,
      'GET',
      new URL(pairing.url).pathname + new URL(pairing.url).search,
    );
    expect(form.status).toBe(200);
    expect(form.body).toContain('Appairer');

    const cookie = await pair(port);
    expect(cookie.startsWith(`${devices.cookie}=`)).toBe(true);
    const headers = { Cookie: cookie };
    expect((await request(lan, port, 'GET', '/api/health', headers)).status).toBe(200);
    expect(await upgrade(`ws://${lan}:${port}/ws/events`, headers)).not.toBe(401);

    // A phone cannot manage the devices: a lost one could not add another.
    expect((await request(lan, port, 'GET', '/api/appareils', headers)).status).toBe(403);
    expect(
      (
        await request(lan, port, 'POST', '/api/appareils/appairage', {
          ...headers,
          Origin: `http://${lan}:${port}`,
        })
      ).status,
    ).toBe(403);

    const { devices: paired } = JSON.parse(
      (await request('127.0.0.1', port, 'GET', '/api/appareils')).body,
    ) as DevicesResponse;
    expect(paired.map((d) => d.name)).toEqual(['Téléphone']);
    expect(
      (await request('127.0.0.1', port, 'DELETE', `/api/appareils/${paired[0].id}`)).status,
    ).toBe(200);
    expect((await request(lan, port, 'GET', '/api/health', headers)).status).toBe(401);
  });

  it('keeps the phone of each instance paired behind the same address (ADR-0057)', async () => {
    const port = await start();
    const mine = await pair(port);
    // Another instance, with another data folder, pairs the same phone: its cookie has its own
    // name, so the browser keeps both, and each instance takes only its own.
    const other = new Devices(path.join(dir, 'autre', 'appareils.json'));
    const token = await other.pair(other.startPairing().code, 'Téléphone');
    const both = `${mine}; ${other.cookie}=${token}`;
    expect((await request(lan, port, 'GET', '/api/health', { Cookie: both })).status).toBe(200);
    const foreign = { Cookie: `${devices.cookie}=${token}` };
    expect((await request(lan, port, 'GET', '/api/health', foreign)).status).toBe(401);
    // A phone paired before, with the cookie every instance shared, keeps working.
    const old = await devices.pair(devices.startPairing().code, 'Ancien');
    const legacy = { Cookie: `polyagent_appareil=${old}` };
    expect((await request(lan, port, 'GET', '/api/health', legacy)).status).toBe(200);
    // Its next page writes the cookie again, under this instance's name.
    const renewed = String((await request(lan, port, 'GET', '/', legacy)).headers['set-cookie']);
    expect(renewed).toContain(`${devices.cookie}=${old};`);
  });

  it('keeps the phone paired when Polyagent is opened again (SameSite=Lax)', async () => {
    const port = await start();
    const res = await request(lan, port, 'GET', '/', { Cookie: await pair(port) });
    // Safari does not send a strict cookie when the app is opened again from the home screen.
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toMatch(/Max-Age=31536000/);
    // An API call does not write it.
    const api = await request(lan, port, 'GET', '/api/health', { Cookie: cookie.split(';')[0] });
    expect(api.headers['set-cookie']).toBeUndefined();
  });

  it('refuses a pairing sent by another site, and a name that is not the PC', async () => {
    const port = await start();
    const pairing = JSON.parse(
      (await request('127.0.0.1', port, 'POST', '/api/appareils/appairage')).body,
    ) as PairingResponse;
    const code = new URL(pairing.url).searchParams.get('code')!;
    const evil = await request(
      lan,
      port,
      'POST',
      '/appairer',
      {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: 'https://site-malveillant.example',
      },
      `code=${code}`,
    );
    expect(evil.status).toBe(403);
    // DNS rebinding: listening everywhere no longer means answering any name.
    const rebind = await request('127.0.0.1', port, 'GET', '/api/health', {
      Host: 'rebind.site-malveillant.example',
    });
    expect(rebind.status).toBe(403);
  });

  it('says how to open Polyagent to the network when it only listens on the PC', async () => {
    const port = await start('127.0.0.1');
    const list = JSON.parse((await request('127.0.0.1', port, 'GET', '/api/appareils')).body);
    expect(list).toMatchObject({ network: false, addresses: [] });
    const res = await request('127.0.0.1', port, 'POST', '/api/appareils/appairage');
    expect(res.status).toBe(409);
    expect(res.body).toContain('--reseau');
  });
});

describe('Polyagent over Tailscale (ADR-0053)', () => {
  const name = 'pc.tailnet-1.ts.net';
  const served: number[] = [];
  let wrongTarget = false;
  const startOnPc = async () => {
    app = createApp({
      terminals: new TerminalManager({ shell: 'bash' }),
      listenHost: '127.0.0.1',
      devices,
      tailscale: async (port) => ({
        installed: true,
        running: true,
        name,
        command: `tailscale serve --bg http://127.0.0.1:${port}`,
        servesUs: !wrongTarget,
        ...(wrongTarget ? { served: 'http://127.0.0.1:5173' } : {}),
      }),
      serve: async (port) => {
        served.push(port);
      },
    });
    await new Promise<void>((resolve) => app!.server.listen(0, '127.0.0.1', resolve));
    return (app.server.address() as AddressInfo).port;
  };

  it('gives no Tailscale address while it leads to another program, and says so', async () => {
    wrongTarget = true;
    try {
      const port = await startOnPc();
      const list = JSON.parse((await request('127.0.0.1', port, 'GET', '/api/appareils')).body) as {
        addresses: string[];
        tailscale: { servesUs: boolean; served: string };
      };
      expect(list.addresses).toEqual([]);
      expect(list.tailscale).toMatchObject({ servesUs: false, served: 'http://127.0.0.1:5173' });
    } finally {
      wrongTarget = false;
    }
  });

  it('takes a request passed on by tailscale serve for a phone, which must be paired', async () => {
    const port = await startOnPc();
    // From the PC itself: as before.
    expect((await request('127.0.0.1', port, 'GET', '/api/health')).status).toBe(200);
    // Passed on by Tailscale, from 127.0.0.1 too: a phone, not the PC.
    const viaTailscale = { Host: name };
    expect((await request('127.0.0.1', port, 'GET', '/api/health', viaTailscale)).status).toBe(401);
    expect(
      (
        await request('127.0.0.1', port, 'GET', '/api/appareils', {
          'Tailscale-User-Login': 'a@b.fr',
        })
      ).status,
    ).toBe(403);
    // Another name than the PC's is still refused (ADR-0032).
    expect((await request('127.0.0.1', port, 'GET', '/', { Host: 'evil.example' })).status).toBe(
      403,
    );
  });

  it('shows Tailscale, publishes Polyagent there on request, and pairs over HTTPS', async () => {
    const port = await startOnPc();
    const list = JSON.parse((await request('127.0.0.1', port, 'GET', '/api/appareils')).body) as {
      addresses: string[];
      tailscale: { running: boolean; name: string; command: string };
    };
    expect(list.tailscale).toMatchObject({ running: true, name });
    expect(list.addresses[0]).toBe(`https://${name}`);

    const published = await request('127.0.0.1', port, 'POST', '/api/appareils/tailscale');
    expect(published.status).toBe(200);
    expect(served).toEqual([port]);

    const pairing = JSON.parse(
      (await request('127.0.0.1', port, 'POST', '/api/appareils/appairage')).body,
    ) as { url: string };
    expect(pairing.url.startsWith(`https://${name}/appairer?code=`)).toBe(true);
    const code = new URL(pairing.url).searchParams.get('code')!;
    const paired = await request(
      '127.0.0.1',
      port,
      'POST',
      '/appairer',
      { Host: name, 'Content-Type': 'application/x-www-form-urlencoded' },
      `code=${code}&nom=Mon+t%C3%A9l%C3%A9phone`,
    );
    expect(paired.status).toBe(303);
    const cookie = String(paired.headers['set-cookie']);
    expect(cookie).toContain('; Secure');
    const token = cookie.split(';')[0];
    expect(
      (await request('127.0.0.1', port, 'GET', '/api/health', { Host: name, Cookie: token }))
        .status,
    ).toBe(200);
  });
});

describe('push notifications through the API (ADR-0053)', () => {
  it('lets this PC and paired devices subscribe, never a device that is not paired', async () => {
    const push = new PushService(path.join(dir, 'notifications.json'), async () => {});
    app = createApp({
      terminals: new TerminalManager({ shell: 'bash' }),
      listenHost: '127.0.0.1',
      devices,
      push,
      tailscale: async () => ({ installed: false, running: false, command: '' }),
    });
    await new Promise<void>((resolve) => app!.server.listen(0, '127.0.0.1', resolve));
    const port = (app.server.address() as AddressInfo).port;
    const key = JSON.parse(
      (await request('127.0.0.1', port, 'GET', '/api/notifications')).body,
    ) as {
      publicKey: string;
      subscribed: boolean;
    };
    expect(key.publicKey.length).toBeGreaterThan(40);
    expect(key.subscribed).toBe(false);
    const subscription = { endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } };
    const body = JSON.stringify({ subscription });
    const json = { 'Content-Type': 'application/json' };
    expect(
      (await request('127.0.0.1', port, 'POST', '/api/notifications/abonnement', json, body))
        .status,
    ).toBe(200);
    expect(await push.subscribed(THIS_PC)).toBe(true);
    // Through Tailscale, without a paired device: refused before reaching the notifications.
    const phone = { ...json, Host: 'pc.tailnet-1.ts.net' };
    expect(
      (await request('127.0.0.1', port, 'POST', '/api/notifications/abonnement', phone, body))
        .status,
    ).toBe(401);
  });
});
