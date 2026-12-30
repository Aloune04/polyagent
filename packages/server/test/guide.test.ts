import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { GuideDocs } from '../src/guide.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

describe('the documentation the guide reads', () => {
  const docs = new GuideDocs(ROOT);

  it('lists the Markdown pages of Polyagent, the ADR and the role sheets', async () => {
    const list = await docs.list();
    const paths = list.map((d) => d.path);
    expect(paths).toContain('README.md');
    expect(paths).toContain('docs/runbook.md');
    expect(paths).toContain('docs/adr/0028-guide-dans-l-aide.md');
    expect(
      list.find((d) => d.path === 'packages/server/equipes/roles/guide-polyagent.md')?.title,
    ).toBe('Rôle : Guide Polyagent');
  });

  it('finds lines with every word, accents aside, and reads only the listed pages', async () => {
    const hits = await docs.search('limite terminaux');
    expect(hits.some((h) => h.path === 'docs/runbook.md')).toBe(true);
    expect(hits.every((h) => /limit/i.test(h.text) && /terminaux/i.test(h.text))).toBe(true);
    expect((await docs.search('tache')).length).toBeGreaterThan(0);
    await expect(docs.search(' ')).rejects.toThrow('mots');

    expect(await docs.read('runbook.md')).toContain('# ');
    await expect(docs.read('../package.json')).rejects.toThrow('introuvable');
    await expect(docs.read('.workspaces/reglages.json')).rejects.toThrow('introuvable');
  });
});
