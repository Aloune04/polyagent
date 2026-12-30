import fs from 'node:fs/promises';
import path from 'node:path';

const SKIP = new Set(['node_modules', '.git', 'dist', '.vite-cache']);

/**
 * Mirrors `src` into `dest` (skipping dependencies and build output), writing only files
 * whose content changed so the dev server hot-reloads just those. Returns changed paths.
 */
export async function syncTree(src: string, dest: string, rel = ''): Promise<string[]> {
  const changed: string[] = [];
  const from = path.join(src, rel);
  const to = path.join(dest, rel);
  await fs.mkdir(to, { recursive: true });
  const entries = await fs.readdir(from, { withFileTypes: true });
  const seen = new Set<string>();

  for (const entry of entries) {
    if (SKIP.has(entry.name)) continue;
    seen.add(entry.name);
    const childRel = path.join(rel, entry.name);
    if (entry.isDirectory()) {
      changed.push(...(await syncTree(src, dest, childRel)));
    } else if (entry.isFile()) {
      const content = await fs.readFile(path.join(src, childRel));
      const target = path.join(dest, childRel);
      const current = await fs.readFile(target).catch(() => undefined);
      if (!current || !current.equals(content)) {
        await fs.writeFile(target, content);
        changed.push(childRel.split(path.sep).join('/'));
      }
    }
  }

  for (const entry of await fs.readdir(to, { withFileTypes: true })) {
    if (SKIP.has(entry.name) || seen.has(entry.name)) continue;
    await fs.rm(path.join(to, entry.name), { recursive: true, force: true });
    changed.push(path.join(rel, entry.name).split(path.sep).join('/'));
  }
  return changed;
}
