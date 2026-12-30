import type http from 'node:http';
import { LIVE_PREFIX } from '@multi-ide/shared';

/** Names of this machine, which a page of Polyagent is opened with. */
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
/** Addresses that open the server to the whole network, on purpose (`HOST`). */
export const EVERYWHERE = new Set(['0.0.0.0', '::', '[::]']);

function hostnameOf(host: string): string {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** Name in an address bar for an IP address (IPv6 between brackets). */
function nameOfAddress(address: string): string {
  return hostnameOf(address.includes(':') && !address.startsWith('[') ? `[${address}]` : address);
}

/**
 * Why a request must be refused, or null (ADR-0032). The server gives real shells, so a web
 * page open in the same browser must not drive it:
 * - its address must name this machine: localhost, the `HOST` it listens on, or, opened to
 *   the network (ADR-0034), one of the machine's own addresses (`networkNames`), so that a
 *   site whose name points to this machine (DNS rebinding) cannot read its answers;
 * - a request that acts (anything but GET and HEAD) and every socket must come from a page of
 *   the same address, or from no page at all (the chefs' tools, scripts, tests). Browsers
 *   always say which page sends them (`Origin`), even for a form or a plain-text POST.
 * The previews (`/live/`) run the agents' application in a sandbox (`Origin: null`): its
 * requests go to the agent's Vite server, never to Polyagent's API, and stay allowed.
 */
export function refusal(
  req: http.IncomingMessage,
  listenHost = '127.0.0.1',
  networkNames: string[] = [],
): string | null {
  const host = req.headers.host ?? '';
  const name = hostnameOf(host);
  const listen = listenHost.toLowerCase();
  const known =
    LOOPBACK.has(name) ||
    name === nameOfAddress(listen) ||
    (EVERYWHERE.has(listen) && networkNames.some((address) => nameOfAddress(address) === name)) ||
    // The PC's name in the person's Tailscale network (ADR-0053): only Tailscale gives out these
    // names, and such a request still needs a paired device.
    (name.endsWith('.ts.net') && name.length > '.ts.net'.length);
  if (!known) {
    return `Adresse inconnue : ${name || '(aucune)'}`;
  }
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (path === LIVE_PREFIX || path.startsWith(`${LIVE_PREFIX}/`)) return null;
  const socket = (req.headers.upgrade ?? '').toLowerCase() === 'websocket';
  const method = req.method ?? 'GET';
  if (!socket && (method === 'GET' || method === 'HEAD')) return null;
  const origin = req.headers.origin;
  if (origin === undefined) return null;
  let from = '';
  try {
    from = new URL(origin).host.toLowerCase();
  } catch {
    // `null` (sandboxed frame, local file) or garbage: not a page of Polyagent.
  }
  return from && from === host.toLowerCase() ? null : `Origine refusée : ${origin}`;
}
