import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import type { DeviceInfo } from '@multi-ide/shared';

/**
 * Cookie a paired device carried before ADR-0057, the same for every instance: still read, so a
 * phone paired then keeps working, but never written again.
 */
export const LEGACY_DEVICE_COOKIE = 'polyagent_appareil';

/**
 * Cookie a paired device carries (ADR-0034), named after the instance's data folder (ADR-0057).
 * A cookie follows the address, not the port: two instances behind the same Tailscale name
 * would else overwrite each other's, and pairing a phone with one would lock it out of the other.
 */
export function deviceCookie(file: string): string {
  const folder = path.resolve(path.dirname(file));
  const key = process.platform === 'win32' ? folder.toLowerCase() : folder;
  return `${LEGACY_DEVICE_COOKIE}_${createHash('sha256').update(key).digest('hex').slice(0, 8)}`;
}
/** A pairing code is good for one device, this long. */
const PAIRING_MS = 5 * 60_000;
/** Wrong short codes tried before the pairing is cancelled: 6 digits, so few tries. */
const SHORT_TRIES = 5;
/** The last use of a device is written at most this often. */
const SEEN_SAVE_MS = 60_000;

interface StoredDevice extends DeviceInfo {
  /** SHA-256 of the device's token: the token itself is only kept by the device. */
  tokenHash: string;
}

export interface Pairing {
  code: string;
  /**
   * The same pairing as 6 digits, typed by hand in an app that cannot scan the QR code: the
   * app of the home screen of an iPhone keeps its own cookies, apart from Safari.
   */
  short: string;
  expiresAt: number;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * True when the request comes from this machine (the PC), not from the network. A request that
 * `tailscale serve` passes on comes from 127.0.0.1 too, but from a phone (ADR-0053): it arrives
 * by the Tailscale name of the PC (`*.ts.net`) or carries Tailscale's headers, and is never
 * taken as the PC's.
 */
export function isLocal(req: http.IncomingMessage): boolean {
  const address = req.socket.remoteAddress ?? '';
  const loopback =
    address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.');
  return loopback && !viaTailscale(req);
}

/** A request passed on by `tailscale serve` (ADR-0053). */
export function viaTailscale(req: http.IncomingMessage): boolean {
  const host = String(req.headers.host ?? '')
    .toLowerCase()
    .replace(/:\d+$/, '');
  return (
    host.endsWith('.ts.net') ||
    req.headers['tailscale-user-login'] !== undefined ||
    req.headers['tailscale-headers-info'] !== undefined
  );
}

/** Addresses of this machine on the local network (IPv4 first), to reach it from a phone. */
export function networkAddresses(): string[] {
  const v4: string[] = [];
  const v6: string[] = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.internal) continue;
      if (entry.family === 'IPv4') v4.push(entry.address);
      else if (!entry.address.startsWith('fe80')) v6.push(entry.address);
    }
  }
  return [...v4, ...v6];
}

/**
 * The phones and other computers allowed to use Polyagent over the network (ADR-0034). A
 * device is paired once with a short-lived code shown on the PC (as a QR code); it then
 * carries a random token in a cookie, of which only a hash is stored here. Removing a device
 * locks it out at once.
 */
export class Devices {
  private devices: StoredDevice[] = [];
  private pairing?: { hash: string; shortHash: string; tries: number; expiresAt: number };
  private writing: Promise<void> = Promise.resolve();
  private seenSaved = 0;

  /** Name of the cookie of this instance's devices. */
  readonly cookie: string;

  constructor(readonly file: string) {
    this.cookie = deviceCookie(file);
  }

  async load(): Promise<void> {
    try {
      const data = JSON.parse(await fs.readFile(this.file, 'utf8')) as { devices?: StoredDevice[] };
      this.devices = data.devices ?? [];
    } catch {
      this.devices = [];
    }
  }

  list(): DeviceInfo[] {
    return this.devices.map(({ id, name, pairedAt, lastSeen }) => ({
      id,
      name,
      pairedAt,
      lastSeen,
    }));
  }

  /**
   * A new pairing code, which replaces any earlier one. `lifetimeMs` is longer for the code
   * written in the logs of a container, read some time after it started.
   */
  startPairing(now = Date.now(), lifetimeMs = PAIRING_MS): Pairing {
    const code = randomBytes(16).toString('hex');
    const short = String(randomInt(0, 1_000_000)).padStart(6, '0');
    this.pairing = {
      hash: hash(code),
      shortHash: hash(short),
      tries: 0,
      expiresAt: now + lifetimeMs,
    };
    return { code, short, expiresAt: this.pairing.expiresAt };
  }

  /**
   * Pairs a device with the current code, long (QR code) or short (6 digits typed), once:
   * answers its token, or undefined. After a few wrong short codes, the pairing is cancelled.
   * A device paired again under the same name replaces the earlier one: the same phone, in
   * Safari then in the app of its home screen, is listed once.
   */
  async pair(code: string, name: string, now = Date.now()): Promise<string | undefined> {
    const pairing = this.pairing;
    if (!pairing || now > pairing.expiresAt) return undefined;
    const digits = code.replace(/\s/g, '');
    const isShort = /^\d{6}$/.test(digits);
    const good = isShort
      ? sameHash(hash(digits), pairing.shortHash)
      : sameHash(hash(code), pairing.hash);
    if (!good) {
      if (isShort && ++pairing.tries >= SHORT_TRIES) this.pairing = undefined;
      return undefined;
    }
    this.pairing = undefined;
    const token = randomBytes(32).toString('base64url');
    const label = name.trim().slice(0, 60) || 'Appareil';
    this.devices = this.devices.filter((d) => d.name.toLowerCase() !== label.toLowerCase());
    this.devices.push({
      id: randomUUID(),
      name: label,
      pairedAt: now,
      lastSeen: now,
      tokenHash: hash(token),
    });
    await this.save();
    return token;
  }

  /** The device a token belongs to, if it is still allowed. */
  check(token: string | undefined, now = Date.now()): DeviceInfo | undefined {
    if (!token) return undefined;
    const tokenHash = hash(token);
    const device = this.devices.find((d) => sameHash(d.tokenHash, tokenHash));
    if (!device) return undefined;
    device.lastSeen = now;
    if (now - this.seenSaved > SEEN_SAVE_MS) {
      this.seenSaved = now;
      void this.save().catch((err: unknown) => console.error('[appareils]', err));
    }
    return device;
  }

  async remove(id: string): Promise<boolean> {
    const before = this.devices.length;
    this.devices = this.devices.filter((d) => d.id !== id);
    if (this.devices.length === before) return false;
    await this.save();
    return true;
  }

  /** Writes the whole file (owner only), one write at a time. */
  private save(): Promise<void> {
    const content = `${JSON.stringify({ devices: this.devices }, null, 2)}\n`;
    this.writing = this.writing
      .catch(() => {})
      .then(async () => {
        await fs.mkdir(path.dirname(this.file), { recursive: true });
        const tmp = `${this.file}.tmp`;
        await fs.writeFile(tmp, content, { mode: 0o600 });
        await fs.rename(tmp, this.file);
      });
    return this.writing;
  }
}

function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}
