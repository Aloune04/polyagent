import type http from 'node:http';
import QRCode from 'qrcode';
import type { DevicesResponse, PairingResponse } from '@multi-ide/shared';
import { LEGACY_DEVICE_COOKIE, isLocal, viaTailscale, type Devices } from './devices.js';
import {
  cachedTailscaleState,
  forgetTailscaleState,
  startServe,
  type TailscaleState,
} from './tailscale.js';
import { EVERYWHERE } from './origin.js';

/** Page a phone opens from the QR code. */
export const PAIRING_PATH = '/appairer';
const DEVICES_API = '/api/appareils';
/** A paired device stays paired a year, then pairs again. */
const COOKIE_MAX_AGE = 365 * 24 * 3600;

export interface NetworkOptions {
  devices: Devices;
  /** The address the server listens on (`HOST`). */
  listenHost: string;
  /** Addresses of the machine on the network (all of them when listening everywhere). */
  networkNames: string[];
  /** Port the server listens on, for the address shown to the phone. */
  port: () => number;
  /** Tailscale on this PC, and how to publish Polyagent there (tests replace them). */
  tailscale?: (port: number) => Promise<TailscaleState>;
  serve?: (port: number) => Promise<void>;
}

/** True when the server listens on the network, not only on this machine. */
export function listensOnNetwork(listenHost: string): boolean {
  const listen = listenHost.toLowerCase();
  return !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(listen);
}

/** Addresses of the PC a phone can open, with the port. */
function addresses(options: NetworkOptions): string[] {
  if (!listensOnNetwork(options.listenHost)) return [];
  const listen = options.listenHost.toLowerCase();
  const names = EVERYWHERE.has(listen) ? options.networkNames : [options.listenHost];
  return names.map((name) => `http://${name.includes(':') ? `[${name}]` : name}:${options.port()}`);
}

/** The device a request comes from, if it is paired (requests from the PC have none). */
export function pairedDevice(req: http.IncomingMessage, devices: Devices) {
  const token = pairedToken(req, devices);
  return token ? devices.check(token) : undefined;
}

/** The token of the cookie that pairs this request, under this instance's name or the old one. */
function pairedToken(req: http.IncomingMessage, devices: Devices): string | undefined {
  for (const name of [devices.cookie, LEGACY_DEVICE_COOKIE]) {
    const token = cookieValue(req, name);
    if (token && devices.check(token)) return token;
  }
  return undefined;
}

/**
 * The cookie of a paired device. `SameSite=Lax`, not `Strict`: Safari on an iPhone does not send
 * a strict cookie when Polyagent is opened again from the home screen or a closed tab, and the
 * phone looked unpaired each time. A request that acts is still refused from another site, by
 * its `Origin` (ADR-0032). Over HTTPS (Tailscale), it never goes out in plain http (ADR-0053).
 */
function deviceCookie(req: http.IncomingMessage, name: string, token: string): string {
  const secure = viaTailscale(req) || req.headers['x-forwarded-proto'] === 'https';
  return `${name}=${token}; Path=/; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;
}

/**
 * Handles what depends on where a request comes from (ADR-0034); answers true when it has
 * answered. From the network, only a paired device gets through, except to the pairing
 * page; the devices are managed from the PC only, so a lost phone cannot add another.
 */
export async function handleNetwork(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  options: NetworkOptions,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const method = req.method ?? 'GET';
  const local = isLocal(req);

  if (url.pathname === PAIRING_PATH) {
    if (local) return redirect(res, '/');
    if (method === 'GET') {
      return html(res, 200, pairingPage(url.searchParams.get('code') ?? '', deviceName(req)));
    }
    if (method === 'POST') {
      const form = new URLSearchParams(await readBody(req));
      const token = await options.devices.pair(
        form.get('code') ?? '',
        form.get('nom')?.trim() || deviceName(req),
      );
      if (!token) {
        return html(
          res,
          403,
          page(
            'Code expiré ou déjà utilisé',
            'Sur le PC, ouvrez Réglages, Téléphone, et affichez un nouveau QR code.',
          ),
        );
      }
      res.writeHead(303, {
        Location: '/',
        'Set-Cookie': deviceCookie(req, options.devices.cookie, token),
      });
      res.end();
      return true;
    }
    return json(res, 405, { error: 'Méthode non prise en charge' });
  }

  if (url.pathname === DEVICES_API || url.pathname.startsWith(`${DEVICES_API}/`)) {
    if (!local) return json(res, 403, { error: 'Les appareils se gèrent depuis le PC' });
    return devicesApi(req, res, url.pathname, method, options);
  }

  if (local) return false;
  const token = pairedToken(req, options.devices);
  if (token) {
    // Each page opened writes the cookie again: a year more, under this instance's name, and
    // `Lax` for a phone paired before with a strict or shared cookie.
    if (method === 'GET' && !url.pathname.startsWith('/api/')) {
      res.setHeader('Set-Cookie', deviceCookie(req, options.devices.cookie, token));
    }
    return false;
  }
  if (method === 'GET' && !url.pathname.startsWith('/api/')) {
    return html(
      res,
      401,
      page(
        'Cet appareil n’est pas appairé',
        'Sur le PC, ouvrez Réglages, Téléphone, puis scannez le QR code avec cet appareil, ou tapez ici le code à 6 chiffres affiché dessous (c’est le moyen pour l’app de l’écran d’accueil d’un iPhone, qui ne partage pas l’appairage de Safari).',
        shortCodeForm(deviceName(req)),
      ),
    );
  }
  return json(res, 401, { error: 'Appareil non appairé' });
}

async function devicesApi(
  _req: http.IncomingMessage,
  res: http.ServerResponse,
  path: string,
  method: string,
  options: NetworkOptions,
): Promise<boolean> {
  const tailscale = await (options.tailscale ?? cachedTailscaleState)(options.port());
  // Over Tailscale first: HTTPS, from anywhere (ADR-0053); then the Wi-Fi addresses. Not when its
  // address leads nowhere or to another program: the phone would get a 502 (Réglages > Téléphone
  // says so).
  const reachable = [
    ...(tailscale.running && tailscale.name && tailscale.servesUs
      ? [`https://${tailscale.name}`]
      : []),
    ...addresses(options),
  ];
  if (path === DEVICES_API && method === 'GET') {
    const body: DevicesResponse = {
      network: listensOnNetwork(options.listenHost),
      addresses: reachable,
      devices: options.devices.list(),
      tailscale,
    };
    return json(res, 200, body);
  }
  if (path === `${DEVICES_API}/tailscale` && method === 'POST') {
    if (!tailscale.running) {
      return json(res, 409, { error: 'Tailscale n’est pas connecté sur ce PC' });
    }
    try {
      await (options.serve ?? startServe)(options.port());
      forgetTailscaleState();
    } catch (err) {
      return json(res, 502, { error: `tailscale serve a échoué : ${(err as Error).message}` });
    }
    return json(res, 200, { ok: true, url: `https://${tailscale.name}` });
  }
  if (path === `${DEVICES_API}/appairage` && method === 'POST') {
    const [address] = reachable;
    if (!address) {
      return json(res, 409, {
        error:
          'Polyagent n’écoute que sur ce PC : connectez Tailscale, ou relancez-le avec pnpm demarrer --reseau',
      });
    }
    const { code, short, expiresAt } = options.devices.startPairing();
    const url = `${address}${PAIRING_PATH}?code=${code}`;
    const qr = await QRCode.toString(url, { type: 'svg', margin: 1 });
    const body: PairingResponse = { url, qr, short, expiresAt };
    return json(res, 200, body);
  }
  const match = path.match(new RegExp(`^${DEVICES_API}/([\\w-]+)$`));
  if (match && method === 'DELETE') {
    if (!(await options.devices.remove(match[1]))) {
      return json(res, 404, { error: 'Appareil inconnu' });
    }
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { error: 'Introuvable' });
}

/** A name for the device from its browser, until it is renamed. */
function deviceName(req: http.IncomingMessage): string {
  const agent = req.headers['user-agent'] ?? '';
  if (/iPhone/.test(agent)) return 'iPhone';
  if (/iPad/.test(agent)) return 'iPad';
  if (/Android/.test(agent)) return 'Téléphone Android';
  if (/Windows/.test(agent)) return 'PC Windows';
  if (/Mac OS/.test(agent)) return 'Mac';
  return 'Appareil';
}

/** The 6 digits shown on the PC, typed in an app that cannot scan the QR code. */
function shortCodeForm(name: string): string {
  const safe = name.replace(/[<>"&]/g, '');
  return `<form method="post" action="${PAIRING_PATH}">
      <label>Code à 6 chiffres<br /><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required /></label>
      <label>Nom de l’appareil<br /><input name="nom" maxlength="60" value="${safe}" /></label>
      <button type="submit">Appairer</button>
    </form>`;
}

function pairingPage(code: string, name: string): string {
  const safe = code.replace(/[^\da-f]/gi, '');
  return page(
    'Appairer cet appareil',
    'Il pourra suivre et piloter Polyagent, sur le Wi-Fi du PC ou par Tailscale. Vous pourrez le retirer à tout moment dans Réglages, Téléphone.',
    `<form method="post" action="${PAIRING_PATH}">
      <input type="hidden" name="code" value="${safe}" />
      <label>Nom de l’appareil<br /><input name="nom" maxlength="60" value="${name.replace(/[<>"&]/g, '')}" /></label>
      <button type="submit">Appairer</button>
    </form>`,
  );
}

function page(title: string, text: string, extra = ''): string {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Polyagent</title>
<style>
  body { font-family: system-ui, sans-serif; background: #111418; color: #e6e6e6; margin: 0; padding: 24px 16px; }
  main { max-width: 420px; margin: 0 auto; }
  h1 { font-size: 20px; }
  p { color: #b0b6bf; line-height: 1.5; }
  label { display: block; margin: 16px 0; }
  input[name="nom"] { width: 100%; box-sizing: border-box; margin-top: 6px; padding: 10px; font-size: 16px; border-radius: 8px; border: 1px solid #39404a; background: #1b1f25; color: inherit; }
  button { width: 100%; padding: 12px; font-size: 16px; border: 0; border-radius: 8px; background: #3b82f6; color: white; }
</style>
</head>
<body><main><h1>${title}</h1><p>${text}</p>${extra}</main></body>
</html>`;
}

function cookieValue(req: http.IncomingMessage, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return undefined;
}

async function readBody(req: http.IncomingMessage, limit = 4_000): Promise<string> {
  let body = '';
  for await (const chunk of req) {
    body += (chunk as Buffer).toString('utf8');
    if (body.length > limit) break;
  }
  return body.slice(0, limit);
}

function redirect(res: http.ServerResponse, location: string): true {
  res.writeHead(303, { Location: location });
  res.end();
  return true;
}

function html(res: http.ServerResponse, status: number, body: string): true {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
  return true;
}

function json(res: http.ServerResponse, status: number, body: unknown): true {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
  return true;
}
