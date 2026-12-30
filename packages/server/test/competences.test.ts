import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Competences, unifiedDiff } from '../src/competences.js';
import { builtInText, copyRoleFiles, loadRoles } from '../src/roles.js';

let tmp: string;
let competences: Competences;
let project: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'competences-'));
  competences = new Competences(path.join(tmp, 'competences'));
  project = path.join(tmp, 'projet');
  await fs.mkdir(project);
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

/** The shipped dev-front sheet with one more line of instructions. */
async function better(line: string): Promise<string> {
  return `${(await builtInText('dev-front')).trimEnd()}\n\n${line}\n`;
}

async function devFront(): Promise<string> {
  const { roles } = await loadRoles(project, false, competences.activeDir);
  return roles.find((r) => r.id === 'dev-front')!.instructions;
}

describe('versioned role sheets', () => {
  it('lists every role of Polyagent with its shipped sheet in use', async () => {
    const { roles, waiting } = await competences.list();
    expect(waiting).toBe(0);
    const front = roles.find((r) => r.role === 'dev-front')!;
    expect(front).toMatchObject({ active: 0, name: 'Développeur front' });
    expect(front.versions).toEqual([
      expect.objectContaining({ version: 0, status: 'active', author: 'Polyagent' }),
    ]);
  });

  it('keeps a proposal waiting: nothing changes before the person applies it', async () => {
    const text = await better('Mesure le ratio WCAG de chaque couleur ajoutée.');
    const v1 = await competences.propose(
      { role: 'dev-front', text, reason: 'Deux agents ont livré un texte illisible' },
      'Compétences',
    );
    expect(v1).toMatchObject({ version: 1, status: 'proposee', author: 'Compétences' });
    expect((await competences.list()).waiting).toBe(1);
    expect(await devFront()).not.toContain('ratio WCAG');

    const sheet = await competences.sheet('dev-front', 1);
    expect(sheet.text).toBe(text);
    expect(sheet.diff).toContain('+Mesure le ratio WCAG de chaque couleur ajoutée.');
    expect(sheet.diff).toMatch(/^--- version 0 \(en usage\)\n\+\+\+ version 1\n@@ /);
  });

  it('refuses a proposal that is not a better sheet of a known role', async () => {
    const text = await better('Une consigne.');
    const propose = (role: string, sheet: string, reason = 'raison') =>
      competences.propose({ role, text: sheet, reason }, 'Compétences');
    await expect(propose('inconnu', text)).rejects.toThrow('Rôle inconnu');
    await expect(propose('dev-front', text, ' ')).rejects.toThrow('Dis pourquoi');
    await expect(propose('dev-front', 'Des consignes sans en-tête')).rejects.toThrow('en-tête');
    await expect(propose('dev-front', await builtInText('dev-front'))).rejects.toThrow('identique');
    // A sheet never gives a role more power.
    const tools = text.replace(/^---\n/, '---\noutils: polyagent\n');
    await expect(propose('dev-front', tools)).rejects.toThrow('outils');
    await expect(propose('dev-front', 'x'.repeat(40_000))).rejects.toThrow('trop longue');
    expect((await competences.list()).waiting).toBe(0);
  });

  it('applies, rolls back in one click, and goes back to the shipped sheet', async () => {
    await competences.propose(
      { role: 'dev-front', text: await better('Version 1.'), reason: 'r1' },
      'Compétences',
    );
    await competences.propose(
      { role: 'dev-front', text: await better('Version 2.'), reason: 'r2' },
      'Compétences',
    );
    await competences.apply('dev-front', 1, true);
    expect(await devFront()).toContain('Version 1.');
    await competences.apply('dev-front', 2, true);
    expect(await devFront()).toContain('Version 2.');
    await expect(competences.apply('dev-front', 1, true)).rejects.toThrow('pas en attente');

    let front = (await competences.list()).roles[0];
    expect(front.role).toBe('dev-front');
    expect(front.active).toBe(2);
    expect(front.versions.map((v) => [v.version, v.status])).toEqual([
      [2, 'active'],
      [1, 'retiree'],
      [0, 'retiree'],
    ]);

    // « Revenir » goes back to the version in use before.
    await competences.revert('dev-front');
    expect(await devFront()).toContain('Version 1.');
    await competences.revert('dev-front', 0);
    expect(await devFront()).toBe(
      (await loadRoles(project)).roles.find((r) => r.id === 'dev-front')!.instructions,
    );
    await expect(competences.revert('dev-front', 0)).rejects.toThrow('déjà en usage');
    front = (await competences.list()).roles.find((r) => r.role === 'dev-front')!;
    expect(front.active).toBe(0);
  });

  it('keeps a refused version in the story, never in use', async () => {
    await competences.propose(
      { role: 'testeur', text: `${(await builtInText('testeur')).trimEnd()}\nNon.\n`, reason: 'r' },
      'Compétences',
    );
    expect(await competences.refuse('testeur', 1)).toMatchObject({ status: 'refusee' });
    await expect(competences.apply('testeur', 1)).rejects.toThrow('pas en attente');
    await expect(competences.revert('testeur', 1)).rejects.toThrow('déjà utilisée');
    expect((await competences.list()).waiting).toBe(0);
  });

  it('lets a project’s own sheet win over an adopted version, and shows it to the coach', async () => {
    await competences.propose(
      { role: 'dev-front', text: await better('Adoptée.'), reason: 'r' },
      'Compétences',
    );
    await competences.apply('dev-front', 1, true);
    const dest = path.join(tmp, 'actuels');
    await copyRoleFiles(project, dest, competences.activeDir);
    expect(await fs.readFile(path.join(dest, 'roles', 'dev-front.md'), 'utf8')).toContain(
      'Adoptée.',
    );

    await fs.mkdir(path.join(project, '.polyagent', 'roles'), { recursive: true });
    await fs.writeFile(
      path.join(project, '.polyagent', 'roles', 'dev-front.md'),
      '---\nnom: Front du projet\n---\nCelle du projet.\n',
    );
    expect(await devFront()).toBe('Celle du projet.');
  });
});

describe('the banc d’essai of a proposed version', () => {
  it('needs reference tasks, then a verdict at least as good before it applies', async () => {
    await competences.propose(
      { role: 'dev-front', text: await better('Banc.'), reason: 'r' },
      'Compétences',
    );
    await expect(competences.benchSheets('dev-front', 1)).rejects.toThrow('Pas de tâche');
    await expect(competences.setTasks('dev-front', [])).rejects.toThrow('De 1 à 3');
    await expect(
      competences.setTasks('dev-front', [{ title: 'T', task: 'Fais', criteria: '' }]),
    ).rejects.toThrow('Tâche 1');
    await competences.setTasks('dev-front', [
      { title: 'Bouton', task: 'Ajoute un bouton', criteria: 'build vert' },
    ]);
    expect(await competences.tasks('dev-front')).toEqual([
      { title: 'Bouton', task: 'Ajoute un bouton', criteria: 'build vert' },
    ]);
    const { before, beforeVersion, after } = await competences.benchSheets('dev-front', 1);
    expect(beforeVersion).toBe(0);
    expect(before.instructions).not.toContain('Banc.');
    expect(after.instructions).toContain('Banc.');

    await expect(competences.judge('dev-front', 1, 'egale', 'x', 'C')).rejects.toThrow(
      'Pas de banc',
    );
    const run = {
      project: 'demo',
      projectName: 'Démo',
      task: 'Bouton',
      before: 'a1',
      beforeVersion: 0,
      after: 'b1',
    };
    await competences.recordRuns('dev-front', 1, [run]);
    await expect(competences.apply('dev-front', 1)).rejects.toThrow('Pas encore de verdict');
    await expect(competences.judge('dev-front', 1, 'super', 'x', 'C')).rejects.toThrow(
      'Verdict attendu',
    );
    await competences.judge('dev-front', 1, 'moins-bonne', 'B oublie le build', 'C');
    // Zero regression: not even knowingly.
    await expect(competences.apply('dev-front', 1, true)).rejects.toThrow('moins bonne');
    // A new bench replaces the verdict.
    await competences.recordRuns('dev-front', 1, [run]);
    const judged = await competences.judge('dev-front', 1, 'meilleure', 'B mesure le ratio', 'C');
    expect(judged.bench).toMatchObject({ verdict: 'meilleure', judgedBy: 'C', runs: [run] });
    expect(await competences.apply('dev-front', 1)).toMatchObject({ status: 'active' });
    expect((await competences.sheet('dev-front', 1)).entry.bench?.verdict).toBe('meilleure');
  });
});

describe('unifiedDiff', () => {
  it('shows only the changed lines with their context', () => {
    const before = Array.from({ length: 20 }, (_, i) => `ligne ${i + 1}`).join('\n');
    const after = before.replace('ligne 10', 'ligne dix');
    expect(unifiedDiff(before, after, 'a', 'b')).toBe(
      [
        '--- a',
        '+++ b',
        '@@ -7,7 +7,7 @@',
        ' ligne 7',
        ' ligne 8',
        ' ligne 9',
        '-ligne 10',
        '+ligne dix',
        ' ligne 11',
        ' ligne 12',
        ' ligne 13',
        '',
      ].join('\n'),
    );
    expect(unifiedDiff(before, before, 'a', 'b')).toBe('');
  });
});
