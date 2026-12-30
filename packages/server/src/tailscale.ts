import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

/** What Polyagent knows of Tailscale on this PC (ADR-0053). */
export interface TailscaleState {
  installed: boolean;
  /** Connected to the person's Tailscale network. */
  running: boolean;
  /** The PC's name there, `pc.tailnet.ts.net`. */
  name?: string;
  /** The command that publishes Polyagent in that network only (never on the Internet). */
  command: string;
  /**
   * Where `tailscale serve` sends the PC's HTTPS address now (`http://127.0.0.1:5173`); none
   * when nothing is published there.
   */
  served?: string;
  /** That address leads to this Polyagent: a phone can reach it. */
  servesUs?: boolean;
}

/** The Tailscale command: on the PATH, else where its installer puts it on Windows. */
export function tailscaleProgram(
  platform: NodeJS.Platform = process.platform,
  exists: (file: string) => boolean = existsSync,
): string {
  const windows = String.raw`C:\Program Files\Tailscale\tailscale.exe`;
  return platform === 'win32' && exists(windows) ? windows : 'tailscale';
}

/** The arguments of `tailscale serve` for Polyagent's port: HTTPS in the tailnet, in the background. */
export function serveArgs(port: number): string[] {
  return ['serve', '--bg', `http://127.0.0.1:${port}`];
}

/** Reads `tailscale status --json`: installed, connected, and the PC's name. */
export async function tailscaleState(
  port: number,
  run: (args: string[]) => Promise<string> = async (args) =>
    (await execFileAsync(tailscaleProgram(), args, { timeout: 5000, windowsHide: true })).stdout,
): Promise<TailscaleState> {
  const command = ['tailscale', ...serveArgs(port)].join(' ');
  let out: string;
  try {
    out = await run(['status', '--json']);
  } catch (err) {
    const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
    return { installed: !missing, running: false, command };
  }
  try {
    const status = JSON.parse(out) as { BackendState?: string; Self?: { DNSName?: string } };
    const name = status.Self?.DNSName?.replace(/\.$/, '') || undefined;
    const running = status.BackendState === 'Running';
    if (!running || !name) return { installed: true, running, name, command };
    const served = await servedTarget(name, run);
    return {
      installed: true,
      running,
      name,
      command,
      ...(served && { served, servesUs: servesPort(served, port) }),
    };
  } catch {
    return { installed: true, running: false, command };
  }
}

/**
 * Where the HTTPS address of the PC leads (`tailscale serve status --json`, handler `/`):
 * another program may have taken it (a dev server on 5173), and a phone then gets a 502.
 */
async function servedTarget(
  name: string,
  run: (args: string[]) => Promise<string>,
): Promise<string | undefined> {
  try {
    const status = JSON.parse(await run(['serve', 'status', '--json'])) as {
      Web?: Record<string, { Handlers?: Record<string, { Proxy?: string }> }>;
    };
    return status.Web?.[`${name}:443`]?.Handlers?.['/']?.Proxy || undefined;
  } catch {
    return undefined;
  }
}

/** `http://127.0.0.1:4000`, `localhost:4000` or `4000` lead to port 4000 of this PC. */
export function servesPort(target: string, port: number): boolean {
  const match = /^(?:https?:\/\/)?(?:(127\.0\.0\.1|localhost|\[::1\]):)?(\d+)\/?$/i.exec(
    target.trim(),
  );
  return Boolean(match && Number(match[2]) === port);
}

/** Publishes Polyagent in the tailnet (`tailscale serve`), at the person's request. */
export async function startServe(
  port: number,
  run: (args: string[]) => Promise<string> = async (args) =>
    (await execFileAsync(tailscaleProgram(), args, { timeout: 20_000, windowsHide: true })).stdout,
): Promise<void> {
  await run(serveArgs(port));
}

/** The last reading, kept 10 s: the settings page asks every 3 s. */
let kept: { at: number; port: number; state: Promise<TailscaleState> } | undefined;

/** Forgets the last reading: after a publication, the page must see it at once. */
export function forgetTailscaleState(): void {
  kept = undefined;
}

export function cachedTailscaleState(port: number): Promise<TailscaleState> {
  if (!kept || kept.port !== port || Date.now() - kept.at > 10_000) {
    kept = { at: Date.now(), port, state: tailscaleState(port) };
  }
  return kept.state;
}
