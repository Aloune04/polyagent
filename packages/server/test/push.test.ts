import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PushService, THIS_PC, WaitWatcher, type Subscription } from '../src/push.js';

let dir: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-push-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const sub = (n: number): Subscription => ({
  endpoint: `https://push.example/${n}`,
  keys: { p256dh: `p${n}`, auth: `a${n}` },
});
const notice = { title: 'Polyagent', body: 'Dev vous attend', tag: '/dev', url: '/?agent=dev' };

describe('push notifications (ADR-0053)', () => {
  it('keeps its VAPID keys, and sends a minimal notice to the paired devices only', async () => {
    const sent: { endpoint: string; payload: string }[] = [];
    const push = new PushService(PushService.fileIn(dir), async (s, payload) => {
      sent.push({ endpoint: s.endpoint, payload });
    });
    const key = await push.publicKey();
    expect(key.length).toBeGreaterThan(40);
    // Kept: the same key after a restart.
    expect(await new PushService(PushService.fileIn(dir)).publicKey()).toBe(key);

    await push.subscribe('telephone', sub(1));
    await push.subscribe(THIS_PC, sub(2));
    await push.subscribe('ancien', sub(3));
    await expect(push.subscribe('x', { endpoint: 'http://non' })).rejects.toThrow('invalide');
    expect(await push.notify(notice, ['telephone'])).toBe(2);
    expect(sent.map((s) => s.endpoint).sort()).toEqual([sub(1).endpoint, sub(2).endpoint]);
    expect(JSON.parse(sent[0].payload)).toEqual(notice);
    // The device no longer paired lost its subscription.
    expect(await push.subscribed('ancien')).toBe(false);
  });

  it('drops a subscription the browser gave up', async () => {
    const push = new PushService(PushService.fileIn(dir), async (s) => {
      if (s.endpoint.endsWith('/1')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
    });
    await push.subscribe('telephone', sub(1));
    await push.subscribe('telephone', sub(2));
    expect(await push.notify(notice, ['telephone'])).toBe(1);
    await push.unsubscribe(sub(2).endpoint);
    expect(await push.subscribed('telephone')).toBe(false);
  });

  it('tells once per wait of an agent, in each project', () => {
    const told: string[] = [];
    const waits = new WaitWatcher((id, name, project) => told.push(`${project}/${id}/${name}`));
    const agent = (state: string) => ({ id: 'dev', name: 'Dev', activity: { state } });
    waits.agent(agent('working'), 'p1');
    waits.agent(agent('waiting'), 'p1');
    waits.agent(agent('waiting'), 'p1');
    waits.agent(agent('waiting'), 'p2');
    waits.agent(agent('idle'), 'p1');
    waits.agent(agent('waiting'), 'p1');
    expect(told).toEqual(['p1/dev/Dev', 'p2/dev/Dev', 'p1/dev/Dev']);
  });

  it('tells once that the AI of an agent stopped, even while it was waiting (ADR-0087)', () => {
    const told: string[] = [];
    const waits = new WaitWatcher((_id, name, _project, why) => told.push(`${name} ${why}`));
    const agent = (state: string, startError?: string) => ({
      id: 'dev',
      name: 'Dev',
      activity: { state },
      startError,
    });
    waits.agent(agent('waiting'));
    waits.agent(agent('idle', 'arrêté'));
    waits.agent(agent('working', 'arrêté'));
    waits.agent(agent('idle'));
    waits.agent(agent('idle', 'arrêté'));
    expect(told).toEqual(['Dev waiting', 'Dev stopped', 'Dev stopped']);
  });
});

describe('push notifications on iPhone (ADR-0053)', () => {
  it('signs as a sender Apple accepts: not a localhost address', async () => {
    const { VAPID_SUBJECT } = await import('../src/push.js');
    expect(VAPID_SUBJECT).toMatch(/^mailto:[^@]+@[a-z0-9-]+\.[a-z]+$/);
    expect(VAPID_SUBJECT).not.toContain('localhost');
  });
});
