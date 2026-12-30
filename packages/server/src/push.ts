import fs from 'node:fs/promises';
import path from 'node:path';
import webpush from 'web-push';

/** What a browser gives when it subscribes (`PushSubscription.toJSON()`). */
export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** The notification, minimal on purpose (ADR-0053): never the question, the project or code. */
export interface Notice {
  title: string;
  body: string;
  /** Replaces the earlier notice of the same agent instead of piling up. */
  tag: string;
  /** Opened when the notice is touched. */
  url: string;
}

interface Stored {
  vapid?: { publicKey: string; privateKey: string };
  subscriptions: { device: string; subscription: Subscription }[];
}

/** Sends one notice; a dead subscription answers 404 or 410. */
export type Sender = (
  subscription: Subscription,
  payload: string,
  vapid: { publicKey: string; privateKey: string },
) => Promise<void>;

/**
 * Who sends, as the push services want it. Apple refuses a `localhost` address (403
 * BadJwtToken); a reserved example address carries nothing about the person.
 */
export const VAPID_SUBJECT = 'mailto:polyagent@example.com';

const send: Sender = async (subscription, payload, vapid) => {
  await webpush.sendNotification(subscription, payload, {
    vapidDetails: { subject: VAPID_SUBJECT, ...vapid },
    TTL: 3600,
  });
};

/** The device a request without a paired device comes from: this PC. */
export const THIS_PC = 'pc';

/**
 * The push notifications of Polyagent (ADR-0053). The VAPID keys are made on first use and kept
 * in the data folder, readable by their owner only. Each subscription belongs to a device: one
 * no longer paired loses its notifications.
 */
export class PushService {
  private data: Stored = { subscriptions: [] };
  private loaded = false;

  constructor(
    private readonly file: string,
    private readonly sender: Sender = send,
  ) {}

  static fileIn(dataDir: string): string {
    return path.join(dataDir, 'notifications.json');
  }

  /** The public key the browsers subscribe with. */
  async publicKey(): Promise<string> {
    return (await this.vapid()).publicKey;
  }

  async subscribe(device: string, raw: unknown): Promise<void> {
    const subscription = checkSubscription(raw);
    await this.load();
    this.data.subscriptions = this.data.subscriptions.filter(
      (s) => s.subscription.endpoint !== subscription.endpoint,
    );
    this.data.subscriptions.push({ device, subscription });
    await this.save();
  }

  async unsubscribe(endpoint: unknown): Promise<void> {
    await this.load();
    this.data.subscriptions = this.data.subscriptions.filter(
      (s) => s.subscription.endpoint !== endpoint,
    );
    await this.save();
  }

  /** Whether this device has a subscription. */
  async subscribed(device: string): Promise<boolean> {
    await this.load();
    return this.data.subscriptions.some((s) => s.device === device);
  }

  /**
   * Sends a notice to every subscribed device that is still paired (or this PC). A dead
   * subscription is dropped. Returns how many went.
   */
  async notify(notice: Notice, paired: string[]): Promise<number> {
    await this.load();
    const keep = new Set([...paired, THIS_PC]);
    const before = this.data.subscriptions.length;
    this.data.subscriptions = this.data.subscriptions.filter((s) => keep.has(s.device));
    if (this.data.subscriptions.length === 0) {
      if (before > 0) await this.save();
      return 0;
    }
    const vapid = await this.vapid();
    const payload = JSON.stringify(notice);
    const dead: string[] = [];
    let sent = 0;
    await Promise.all(
      this.data.subscriptions.map(async ({ subscription }) => {
        try {
          await this.sender(subscription, payload, vapid);
          sent += 1;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) dead.push(subscription.endpoint);
          else console.error('[notifications]', (err as Error).message);
        }
      }),
    );
    if (dead.length > 0 || this.data.subscriptions.length !== before) {
      this.data.subscriptions = this.data.subscriptions.filter(
        (s) => !dead.includes(s.subscription.endpoint),
      );
      await this.save();
    }
    return sent;
  }

  private async vapid(): Promise<{ publicKey: string; privateKey: string }> {
    await this.load();
    if (!this.data.vapid) {
      this.data.vapid = webpush.generateVAPIDKeys();
      await this.save();
    }
    return this.data.vapid;
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<Stored>;
      this.data = {
        vapid: raw.vapid,
        subscriptions: Array.isArray(raw.subscriptions) ? raw.subscriptions : [],
      };
    } catch {
      // Nothing yet.
    }
    this.loaded = true;
  }

  private async save(): Promise<void> {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(this.data, null, 2), { mode: 0o600 });
  }
}

function checkSubscription(raw: unknown): Subscription {
  const s = (raw ?? {}) as Partial<Subscription>;
  if (
    typeof s.endpoint !== 'string' ||
    !/^https:\/\//.test(s.endpoint) ||
    s.endpoint.length > 2000 ||
    typeof s.keys?.p256dh !== 'string' ||
    typeof s.keys?.auth !== 'string'
  ) {
    throw new Error('Abonnement aux notifications invalide');
  }
  return { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } };
}

/**
 * Follows the agents of every project and tells when one starts to wait for an answer (ADR-0048
 * gives a sure state for Claude Code): once per wait.
 */
export class WaitWatcher {
  /** What each agent was last told for: it waits, or its AI stopped (ADR-0087). */
  private readonly told = new Map<string, 'waiting' | 'stopped'>();

  constructor(
    private readonly onWait: (
      key: string,
      name: string,
      project: string | undefined,
      why: 'waiting' | 'stopped',
    ) => void,
  ) {}

  /** An agent's state changed; `key` names it across projects. */
  agent(
    agent: { id: string; name: string; activity: { state: string }; startError?: string },
    project?: string,
  ): void {
    const key = `${project ?? ''}/${agent.id}`;
    const why = agent.startError
      ? 'stopped'
      : agent.activity.state === 'waiting'
        ? 'waiting'
        : undefined;
    if (!why) return void this.told.delete(key);
    if (this.told.get(key) === why) return;
    this.told.set(key, why);
    this.onWait(agent.id, agent.name, project, why);
  }

  removed(id: string, project?: string): void {
    this.told.delete(`${project ?? ''}/${id}`);
  }
}
