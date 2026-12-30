import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NOTE_LIMIT, ProjectMemory, slugOf } from '../src/memoire.js';

let tmp: string;
let memory: ProjectMemory;
const at = new Date('2026-12-15T09:30:00Z');

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'memoire-'));
  memory = new ProjectMemory(tmp);
  await memory.ensure('Démo');
});
afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('memory of a project (ADR-0068)', () => {
  it('starts with projet.md, never rewritten', async () => {
    const file = path.join(tmp, 'memoire', 'projet.md');
    expect(await fs.readFile(file, 'utf8')).toMatch(/^# Mémoire du projet Démo/);
    await memory.note({ agent: 'chef', kind: 'projet', text: 'Node 22 obligatoire.' }, at);
    await memory.ensure('Démo');
    const text = await fs.readFile(file, 'utf8');
    expect(text).toContain('## 2026-12-15 09:30 — chef\n\nNode 22 obligatoire.');
  });

  it('keeps a notebook per agent, notes added after, with the AI that wrote them', async () => {
    await memory.note(
      { agent: 'dev-front', kind: 'agent', text: 'Fait : en-tête.', ai: 'claude' },
      at,
    );
    await memory.note(
      { agent: 'dev-front', kind: 'agent', text: 'Reste : pied.', ai: 'codex' },
      at,
    );
    const text = await memory.read('agents/dev-front');
    expect(text).toMatch(/^# Carnet de dev-front/);
    expect(text.indexOf('dev-front, claude')).toBeLessThan(text.indexOf('dev-front, codex'));
    expect(text).toContain('Reste : pied.');
  });

  it('writes one file per decision, with a header Obsidian reads', async () => {
    const file = await memory.note(
      {
        agent: 'archi',
        kind: 'decision',
        title: 'Numéro de pièce jamais redonné',
        text: 'Compteur par dossier.',
        ai: 'codex',
      },
      at,
    );
    expect(file).toBe('decisions/numero-de-piece-jamais-redonne.md');
    const text = await memory.read(file);
    expect(text).toMatch(/^---\nagent: archi\nia: codex\ndate: 2026-12-15\nstatut: active\n---/);
    expect(text).toContain('[[projet]]');
    await expect(memory.note({ agent: 'a', kind: 'piege', text: 'sans titre' })).rejects.toThrow(
      /titre/,
    );
  });

  it('lists the notes, project first, and reads nothing outside', async () => {
    await memory.note({ agent: 'b', kind: 'agent', text: 'x' });
    await memory.note({ agent: 'a', kind: 'piege', title: 'Port', text: 'y' });
    expect(await memory.list()).toEqual(['projet.md', 'agents/b.md', 'pieges/port.md']);
    expect(await memory.read()).toContain('- agents/b.md : Carnet de b');
    await expect(memory.read('../questions')).rejects.toThrow(/Hors de la mémoire/);
    await expect(memory.read('inconnu')).rejects.toThrow(/Pas de note/);
  });

  it('refuses an empty or too long note, an unknown kind', async () => {
    await expect(memory.note({ agent: 'a', kind: 'agent', text: '  ' })).rejects.toThrow(/vide/);
    await expect(
      memory.note({ agent: 'a', kind: 'agent', text: 'x'.repeat(NOTE_LIMIT + 1) }),
    ).rejects.toThrow(/trop longue/);
    await expect(memory.note({ agent: 'a', kind: 'secret' as 'agent', text: 'x' })).rejects.toThrow(
      /inconnu/,
    );
  });

  it('never mixes two notes written at once', async () => {
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        memory.note({ agent: 'a', kind: 'agent', text: `note ${i}` }),
      ),
    );
    const text = await memory.read('agents/a.md');
    expect(text.match(/^# Carnet de a/gm)).toHaveLength(1);
    expect(text.match(/^note \d+$/gm)).toHaveLength(20);
  });

  it('names files from titles', () => {
    expect(slugOf('Port de l’API (Vite) !')).toBe('port-de-l-api-vite');
    expect(slugOf('../..')).toBe('');
  });
});
