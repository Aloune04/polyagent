import { describe, expect, it } from 'vitest';
import { serveArgs, servesPort, tailscaleProgram, tailscaleState } from '../src/tailscale.js';

describe('Tailscale on this PC (ADR-0053)', () => {
  it('reads whether it is connected and the PC’s name', async () => {
    const status = JSON.stringify({
      BackendState: 'Running',
      Self: { DNSName: 'pc.tailnet-1.ts.net.' },
    });
    const noServe = async (args: string[]) => (args[0] === 'serve' ? '{}' : status);
    expect(await tailscaleState(4000, noServe)).toEqual({
      installed: true,
      running: true,
      name: 'pc.tailnet-1.ts.net',
      command: 'tailscale serve --bg http://127.0.0.1:4000',
    });
    const stopped = JSON.stringify({ BackendState: 'Stopped', Self: { DNSName: 'pc.t.ts.net.' } });
    expect((await tailscaleState(4000, async () => stopped)).running).toBe(false);
    const missing = Object.assign(new Error('absent'), { code: 'ENOENT' });
    expect(
      await tailscaleState(4000, async () => {
        throw missing;
      }),
    ).toMatchObject({ installed: false, running: false });
  });

  it('publishes in the tailnet only, never with Funnel', () => {
    expect(serveArgs(4000)).toEqual(['serve', '--bg', 'http://127.0.0.1:4000']);
    expect(serveArgs(4000).join(' ')).not.toContain('funnel');
    expect(tailscaleProgram('linux')).toBe('tailscale');
    expect(tailscaleProgram('win32', () => true)).toBe(
      String.raw`C:\Program Files\Tailscale\tailscale.exe`,
    );
  });

  it('tells where the HTTPS address leads: this Polyagent, or another program', async () => {
    const status = JSON.stringify({ BackendState: 'Running', Self: { DNSName: 'pc.t.ts.net.' } });
    const serving = (target: string) => async (args: string[]) =>
      args[0] === 'serve'
        ? JSON.stringify({ Web: { 'pc.t.ts.net:443': { Handlers: { '/': { Proxy: target } } } } })
        : status;
    // Seen on a real PC: a dev server had taken the address, the phone got a 502.
    expect(await tailscaleState(4000, serving('http://127.0.0.1:5173'))).toMatchObject({
      served: 'http://127.0.0.1:5173',
      servesUs: false,
    });
    expect(await tailscaleState(4000, serving('http://127.0.0.1:4000'))).toMatchObject({
      servesUs: true,
    });
    expect(servesPort('localhost:4000', 4000)).toBe(true);
    expect(servesPort('4000', 4000)).toBe(true);
    expect(servesPort('http://192.168.1.2:4000', 4000)).toBe(false);
  });
});
