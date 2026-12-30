import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BuildState } from '@multi-ide/shared';
import { buildGraph } from '../src/graph.js';
// @ts-expect-error plain JS module without types
import { tagSource } from '../live/tag-source.mjs';

let root: string;
const ok: BuildState = { status: 'success', run: 1, errors: [], output: '', stale: false };

async function write(file: string, content: string, base = root) {
  await fs.mkdir(path.dirname(path.join(base, file)), { recursive: true });
  await fs.writeFile(path.join(base, file), content);
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-graph-'));
  await write('src/main.tsx', "import './styles.css';\nimport { App } from './App';\n");
  await write('src/styles.css', 'body {}');
  await write(
    'src/App.tsx',
    "import { List } from './components/List';\nimport type { X } from './types.js';\nexport function App() { return <List />; }\n",
  );
  await write('src/components/List.tsx', 'export function List() { return <ul />; }\n');
  await write('src/types.ts', 'export type X = 1;\n');
  await write('src/vite-env.d.ts', '/// <reference types="vite/client" />\n');
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe('architecture graph', () => {
  it('builds nodes from source files and edges from relative imports', async () => {
    const graph = await buildGraph({
      root,
      build: ok,
      changedFromBase: ['src/components/List.tsx'],
    });
    expect(graph.nodes.map((n) => n.id)).toEqual([
      'src/App.tsx',
      'src/components/List.tsx',
      'src/main.tsx',
      'src/styles.css',
      'src/types.ts',
    ]);
    expect(graph.edges.map((e) => `${e.from}->${e.to}`).sort()).toEqual([
      'src/App.tsx->src/components/List.tsx',
      'src/App.tsx->src/types.ts',
      'src/main.tsx->src/App.tsx',
      'src/main.tsx->src/styles.css',
    ]);
    const byId = Object.fromEntries(graph.nodes.map((n) => [n.id, n]));
    expect(byId['src/main.tsx'].kind).toBe('entry');
    expect(byId['src/App.tsx'].kind).toBe('component');
    expect(byId['src/types.ts'].kind).toBe('module');
    expect(byId['src/styles.css'].kind).toBe('style');
    expect(byId['src/components/List.tsx'].changed).toBe(true);
    expect(byId['src/App.tsx'].changed).toBe(false);
    expect(graph.nodes.every((n) => n.status === 'done')).toBe(true);
  });

  it('shows planned files as "à faire" and links them to their parent', async () => {
    await write(
      'architecture.json',
      JSON.stringify({
        nodes: [{ file: 'src/components/Chart.tsx', label: 'Graphique', parent: 'src/App.tsx' }],
      }),
    );
    const graph = await buildGraph({ root, build: ok, changedFromBase: [] });
    const chart = graph.nodes.find((n) => n.id === 'src/components/Chart.tsx')!;
    expect(chart).toMatchObject({ status: 'todo', planned: true, label: 'Graphique' });
    expect(graph.edges).toContainEqual({
      from: 'src/App.tsx',
      to: 'src/components/Chart.tsx',
      planned: true,
    });
  });

  it('marks files with build errors and files edited since the last build', async () => {
    const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'multi-ide-stage-'));
    try {
      for (const f of ['src/main.tsx', 'src/App.tsx', 'src/types.ts', 'src/styles.css']) {
        await fs.mkdir(path.dirname(path.join(stage, f)), { recursive: true });
        await fs.copyFile(path.join(root, f), path.join(stage, f));
      }
      await write('src/components/List.tsx', 'old', stage);
      const failed: BuildState = {
        ...ok,
        status: 'failed',
        errors: ["src/App.tsx(3,1): error TS2322: Type 'string' is not assignable"],
      };
      const graph = await buildGraph({
        root,
        buildSources: stage,
        build: failed,
        changedFromBase: [],
      });
      const byId = Object.fromEntries(graph.nodes.map((n) => [n.id, n]));
      expect(byId['src/App.tsx'].status).toBe('error');
      expect(byId['src/App.tsx'].errors).toHaveLength(1);
      expect(byId['src/components/List.tsx'].status).toBe('in-progress');
      expect(byId['src/types.ts'].status).toBe('done');
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  });
});

describe('source tags for the preview', () => {
  it('tags intrinsic JSX elements with their file and line, not generics or components', () => {
    const out: string = tagSource(
      [
        'export function C() {',
        '  const [n] = useState<number>(0);',
        '  return (',
        '    <section className="x">',
        '      {n < 2 && <b>x</b>}',
        '      <Child />',
        '    </section>',
        '  );',
        '}',
      ].join('\n'),
      'src/C.tsx',
    );
    expect(out).toContain('useState<number>(0)');
    expect(out).toContain('<section data-mide-src="src/C.tsx:4" className="x">');
    expect(out).toContain('<b data-mide-src="src/C.tsx:5">');
    expect(out).toContain('<Child />');
    expect(out).toContain('n < 2');
  });
});
