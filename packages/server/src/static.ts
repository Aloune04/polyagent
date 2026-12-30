import fs from 'node:fs/promises';
import path from 'node:path';
import type http from 'node:http';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Serves a file from `root`, refusing paths that escape it. Falls back to index.html.
 * `cacheControl` replaces the default `no-store` (files whose name changes with their content).
 */
export async function serveStatic(
  res: http.ServerResponse,
  root: string,
  relative: string,
  cacheControl = 'no-store',
): Promise<boolean> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(relative || 'index.html');
  } catch {
    return false;
  }
  const file = path.resolve(root, `.${path.posix.sep}${decoded}`);
  if (file !== root && !file.startsWith(root + path.sep)) return false;
  for (const candidate of [file, path.join(file, 'index.html')]) {
    try {
      const stat = await fs.stat(candidate);
      if (!stat.isFile()) continue;
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(candidate)] ?? 'application/octet-stream',
        'Cache-Control': cacheControl,
        // The preview iframe is sandboxed (opaque origin), so its module scripts load via CORS.
        'Access-Control-Allow-Origin': '*',
      });
      res.end(await fs.readFile(candidate));
      return true;
    } catch {
      // try next candidate
    }
  }
  return false;
}
