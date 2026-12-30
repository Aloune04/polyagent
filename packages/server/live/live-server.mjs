#!/usr/bin/env node
// Runs the project's own Vite dev server on an agent's preview snapshot.
// Usage (cwd = snapshot folder): node live-server.mjs <port> <base>
// Prints "READY <port>" once listening. The snapshot only ever receives files that
// built successfully, so the live preview never shows code that does not compile.
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { listenOnlyHere } from './local-only.mjs';
import { tagSource } from './tag-source.mjs';

listenOnlyHere();
const [port, base] = process.argv.slice(2);
const root = process.cwd();
const require = createRequire(path.join(root, 'package.json'));
const vite = await import(pathToFileURL(require.resolve('vite')).href);

/**
 * Injected in the preview page:
 * - outlines elements added after the first render, so new UI is easy to spot;
 * - talks to the IDE (postMessage): highlights the elements rendered by a given source
 *   file, and in "pick" mode reports which source file rendered the clicked element.
 */
const HIGHLIGHT = `
const style = document.createElement('style');
style.textContent = [
  '[data-mide-new]{outline:2px solid #6c8cff;outline-offset:3px;border-radius:4px;transition:outline-color 2s ease-out}',
  '[data-mide-new="fading"]{outline-color:transparent}',
  '[data-mide-focus]{outline:3px solid #f5a623 !important;outline-offset:3px;border-radius:4px;background-color:rgb(245 166 35 / 0.08)}',
  '[data-mide-hover]{outline:2px dashed #6c8cff !important;outline-offset:2px;cursor:crosshair}',
].join('');
document.head.appendChild(style);

const send = (msg) => parent.postMessage({ source: 'multi-ide-preview', ...msg }, '*');
const fileOf = (el) => el.getAttribute('data-mide-src').replace(/:\\d+$/, '');
let picking = false;

function highlight(file) {
  document.querySelectorAll('[data-mide-focus]').forEach((el) => el.removeAttribute('data-mide-focus'));
  if (!file) return;
  const all = [...document.querySelectorAll('[data-mide-src]')].filter((el) => fileOf(el) === file);
  // Outline only the outermost elements of that file.
  const roots = all.filter((el) => !all.some((other) => other !== el && other.contains(el)));
  roots.forEach((el) => el.setAttribute('data-mide-focus', ''));
  roots[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  send({ type: 'highlighted', file, count: roots.length });
}

function setHover(el) {
  document.querySelectorAll('[data-mide-hover]').forEach((e) => e.removeAttribute('data-mide-hover'));
  el?.setAttribute('data-mide-hover', '');
}

window.addEventListener('message', (event) => {
  const data = event.data;
  if (event.source !== parent || data?.source !== 'multi-ide') return;
  if (data.type === 'highlight') highlight(data.file);
  if (data.type === 'pick') {
    picking = !!data.enabled;
    if (!picking) setHover(null);
  }
});
document.addEventListener('mouseover', (e) => {
  if (picking) setHover(e.target.closest?.('[data-mide-src]'));
}, true);
document.addEventListener('click', (e) => {
  if (!picking) return;
  const el = e.target.closest?.('[data-mide-src]');
  if (!el) return;
  e.preventDefault();
  e.stopPropagation();
  picking = false;
  setHover(null);
  const [file, line] = el.getAttribute('data-mide-src').split(/:(?=\\d+$)/);
  highlight(file);
  send({ type: 'picked', file, line: Number(line) });
}, true);
send({ type: 'ready' });
const ready = performance.now() + 1500;
new MutationObserver((mutations) => {
  if (performance.now() < ready) return;
  for (const m of mutations) {
    for (const node of m.addedNodes) {
      if (node.nodeType !== 1 || node.tagName === 'STYLE' || node.tagName === 'SCRIPT') continue;
      node.setAttribute('data-mide-new', 'on');
      setTimeout(() => node.setAttribute('data-mide-new', 'fading'), 1200);
      setTimeout(() => node.removeAttribute('data-mide-new'), 3500);
    }
  }
}).observe(document.documentElement, { childList: true, subtree: true });
`;

const server = await vite.createServer({
  root,
  base,
  configFile: path.join(root, 'vite.config.ts'),
  // Each agent gets its own cache: the dependencies folder is shared between agents.
  cacheDir: path.join(root, '.vite-cache'),
  clearScreen: false,
  logLevel: 'warn',
  server: {
    port: Number(port),
    strictPort: true,
    host: '127.0.0.1',
    hmr: { overlay: false },
    // The preview iframe is sandboxed (opaque "null" origin), so allow cross-origin loads.
    cors: { origin: '*' },
  },
  plugins: [
    {
      // Tags every HTML element written in a source file with its origin, so the IDE can
      // map schema nodes to rendered elements. Only the preview copy is affected.
      name: 'multi-ide-source-tags',
      enforce: 'pre',
      transform(code, id) {
        const file = path.relative(root, id.split('?')[0]).split(path.sep).join('/');
        if (!/^src\/.*\.[jt]sx$/.test(file)) return null;
        return { code: tagSource(code, file), map: null };
      },
    },
    {
      name: 'multi-ide-highlight',
      transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'module' }, children: HIGHLIGHT }],
    },
  ],
});
await server.listen();
console.log(`READY ${port}`);

const stop = () => server.close().then(() => process.exit(0));
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
