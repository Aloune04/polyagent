import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { detectProjectPorts, portText, PortRegistry } from '../src/ports.js';

let dir: string;
const reserved = { server: 4000, previews: { first: 5300, count: 200 } };
const free = async () => true;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ports-'));
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

async function write(file: string, content: string) {
  await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
  await fs.writeFile(path.join(dir, file), content);
}

describe('the ports a project already says (ADR-0057)', () => {
  it('reads Vite, a script, Spring, never .env', async () => {
    await write('frontend/vite.config.ts', 'export default { server: { port: 5173 } };\n');
    await write('package.json', '{ "scripts": { "dev": "next dev --port 3001" } }');
    await write('backend/src/main/resources/application.properties', 'server.port=8081\n');
    await write('.env', 'PORT=9999\n');
    expect(await detectProjectPorts(dir)).toEqual([
      { port: 3001, file: 'package.json' },
      { port: 5173, file: 'frontend/vite.config.ts' },
      { port: 8081, file: 'backend/src/main/resources/application.properties' },
    ]);
  });

  it('reads the port of a Spring YAML file', async () => {
    await write(
      'src/main/resources/application.yml',
      'spring:\n  name: x\nserver:\n  port: 8085\n',
    );
    expect(await detectProjectPorts(dir)).toEqual([
      { port: 8085, file: 'src/main/resources/application.yml' },
    ]);
  });
});

describe('one port per project', () => {
  const registry = () => new PortRegistry(path.join(dir, 'ports.json'), reserved, free);

  it("keeps the configuration's port when nobody else uses it", async () => {
    const ports = registry();
    expect(await ports.assign('D:/a', [{ port: 5173, file: 'vite.config.ts' }])).toEqual({
      port: 5173,
      file: 'vite.config.ts',
    });
  });

  it("never gives Polyagent's port, its previews' nor another project's", async () => {
    const ports = registry();
    const polyagent = await ports.assign('D:/a', [{ port: 4000, file: 'package.json' }]);
    expect(polyagent).toEqual({
      port: 6001,
      conflict: { port: 4000, file: 'package.json', reason: 'le port de Polyagent (4000)' },
    });
    const preview = await ports.assign('D:/b', [{ port: 5310, file: 'vite.config.ts' }]);
    expect(preview.port).toBe(6002);
    expect(preview.conflict?.reason).toMatch(/aperçus/);
    await ports.assign('D:/c', [{ port: 5173, file: 'vite.config.ts' }]);
    const twin = await ports.assign('D:/d', [{ port: 5173, file: 'vite.config.ts' }]);
    expect(twin).toMatchObject({ port: 6003, conflict: { reason: 'le projet c' } });
  });

  it('gives a project without a port the next free one, kept across restarts', async () => {
    const taken = new Set([6001]);
    const ports = new PortRegistry(
      path.join(dir, 'ports.json'),
      reserved,
      async (p) => !taken.has(p),
    );
    expect((await ports.assign('D:/a', [])).port).toBe(6002);
    const again = new PortRegistry(path.join(dir, 'ports.json'), reserved, free);
    expect((await again.assign('D:/a', [])).port).toBe(6002);
    // Its configuration now says a free port: that one wins.
    expect((await again.assign('D:/a', [{ port: 7000, file: 'vite.config.ts' }])).port).toBe(7000);
    expect(await again.list()).toEqual({ 'D:/a': 7000 });
  });

  it('never gives a port the browsers refuse, even one kept before', async () => {
    await fs.writeFile(
      path.join(dir, 'ports.json'),
      JSON.stringify({ projects: { 'D:/a': 6000 } }),
    );
    const ports = registry();
    expect((await ports.assign('D:/a', [])).port).toBe(6001);
    const said = await ports.assign('D:/b', [{ port: 6000, file: 'vite.config.ts' }]);
    expect(said).toMatchObject({ port: 6002, conflict: { reason: /ERR_UNSAFE_PORT/ } });
  });

  it('tells the agents their port, and the file to fix', () => {
    expect(portText(undefined)).toBe('');
    const text = portText({
      port: 6000,
      conflict: { port: 4000, file: 'package.json', reason: 'le port de Polyagent (4000)' },
    });
    expect(text).toContain('écoute sur le port **6000**');
    expect(text).toContain('`package.json` dit le port 4000, déjà pris par le port de Polyagent');
  });

  it('says a port the browsers refuse as it is, not as taken', async () => {
    const said = await registry().assign('D:/a', [{ port: 6000, file: 'package.json' }]);
    expect(portText(said)).toContain(
      '`package.json` dit le port 6000, que les navigateurs refusent (ERR_UNSAFE_PORT) : remplace-le par 6001',
    );
  });
});
