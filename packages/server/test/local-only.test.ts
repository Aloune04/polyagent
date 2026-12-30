import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const client = new URL('../../client/package.json', import.meta.url);
const vite = pathToFileURL(createRequire(client).resolve('vite')).href;
const localOnly = new URL('../live/local-only.mjs', import.meta.url).href;

/** The addresses a real Vite server opens, its trials included, from its start to its end. */
function opened(before: string): string[] {
  const script = `
    import net from 'node:net';
    const seen = new Set();
    const { emit } = net.Server.prototype;
    net.Server.prototype.emit = function (name, ...args) {
      if (name === 'listening') seen.add(this.address().address);
      return emit.call(this, name, ...args);
    };
    ${before}
    const { createServer } = await import(${JSON.stringify(vite)});
    const server = await createServer({
      configFile: false,
      logLevel: 'silent',
      optimizeDeps: { noDiscovery: true },
      server: { host: '127.0.0.1', port: 5790 },
    });
    await server.listen();
    await server.close();
    console.log(JSON.stringify([...seen]));
    process.exit(0);`;
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    encoding: 'utf8',
  });
  return JSON.parse(out.trim().split('\n').at(-1)!) as string[];
}

it('the preview never opens a port outside this machine, which the firewall would ask about', () => {
  // Vite alone does: the day this fails, `local-only.mjs` is no longer needed.
  expect(opened('')).toContain('0.0.0.0');
  const here = opened(`(await import(${JSON.stringify(localOnly)})).listenOnlyHere();`);
  expect(here).toContain('127.0.0.1');
  expect(here.filter((a) => a !== '127.0.0.1' && a !== '::1')).toEqual([]);
}, 60_000);
