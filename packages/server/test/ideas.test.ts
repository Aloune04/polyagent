import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IdeaBoard } from '@multi-ide/shared';
import { BOARD_SIZE, Ideas } from '../src/ideas.js';

let tmp: string;
let file: string;

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-idees-'));
  file = Ideas.fileIn(tmp);
});

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true });
});

describe('the whiteboard of ideas (ADR-0059)', () => {
  it('lays post-its, gathers them into ideas, and keeps them', async () => {
    const seen: IdeaBoard[] = [];
    const ideas = new Ideas(file, (b) => seen.push(b));
    const first = await ideas.addNote({ text: '  Lire à deux  ' });
    expect(first).toMatchObject({ text: 'Lire à deux', x: 40, y: 40, color: 'jaune' });
    // Without a place, next to the last one.
    expect(await ideas.addNote({ text: 'Prêter un livre' })).toMatchObject({ x: 70, y: 70 });
    // An idea named by its title is created once, then found again.
    const club = await ideas.addNote({ text: 'Club de lecture', idea: 'Lecture partagée' });
    const again = await ideas.addNote({
      text: 'Avis',
      idea: 'lecture partagée',
      author: 'directeur',
    });
    const board = await ideas.board();
    expect(board.ideas).toEqual([
      { id: club.idea, title: 'Lecture partagée', status: 'brouillon', at: expect.any(Number) },
    ]);
    expect(again).toMatchObject({ idea: club.idea, author: 'directeur' });
    expect(seen).toHaveLength(4);
    expect((await new Ideas(file).board()).notes).toHaveLength(4);

    // Moved, recolored, put in the idea, then out of it; kept inside the board.
    const moved = await ideas.updateNote(first.id, {
      x: 99_999,
      y: -5,
      color: 'bleu',
      idea: club.idea,
    });
    expect(moved).toMatchObject({
      x: BOARD_SIZE.width - 200,
      y: 0,
      color: 'bleu',
      idea: club.idea,
    });
    expect(await ideas.updateNote(first.id, { idea: null })).not.toHaveProperty('idea');

    // An idea removed leaves its post-its on the board.
    await ideas.removeIdea(club.idea!);
    const after = await ideas.board();
    expect(after.ideas).toEqual([]);
    expect(after.notes.every((n) => !n.idea)).toBe(true);
    await ideas.removeNote(first.id);
    expect((await ideas.board()).notes).toHaveLength(3);
  });

  it('refuses what is not a post-it, and changes nothing then', async () => {
    const ideas = new Ideas(file);
    await expect(ideas.addNote({ text: '   ' })).rejects.toThrow('Texte manquant');
    await expect(ideas.addNote({ text: 'x', color: 'violet' })).rejects.toThrow('Couleur');
    await expect(ideas.updateNote('n-inconnu', { text: 'x' })).rejects.toThrow('introuvable');
    const note = await ideas.addNote({ text: 'Idée' });
    await expect(ideas.updateNote(note.id, { idea: 'inconnue' })).rejects.toThrow(
      'Idée introuvable : inconnue',
    );
    expect((await ideas.board()).notes).toEqual([note]);
    await expect(ideas.addIdea({ title: '' })).rejects.toThrow('Titre manquant');
  });
});

describe('the study of an idea (ADR-0059, part 2)', () => {
  it('asks its parts, the innovation one when wanted, and is studied once all are written', async () => {
    const ideas = new Ideas(file);
    const idea = await ideas.addIdea({ title: 'Club de lecture' });
    await expect(ideas.writeStudy(idea.id, 'chef', { text: 'x', by: 'Chef' })).rejects.toThrow(
      'Pas d’étude demandée',
    );
    const asked = await ideas.askStudy(idea.id, false);
    expect(asked).toMatchObject({
      status: 'etude',
      study: { parts: ['chef', 'finances', 'competences', 'critique'], written: {} },
    });
    await expect(
      ideas.writeStudy(idea.id, 'innovation', { text: 'x', by: 'Innovation' }),
    ).rejects.toThrow('Partie : chef, finances, competences, critique');
    for (const part of ['chef', 'finances', 'competences'] as const) {
      expect(
        (await ideas.writeStudy(idea.id, part, { text: `Partie ${part}`, by: 'A' })).status,
      ).toBe('etude');
    }
    // Only the chef's part says the teams (ADR-0079).
    const teams = ['dev', 'design'];
    await ideas.writeStudy(idea.id, 'finances', { text: 'Coût', by: 'A', teams: ['juridique'] });
    expect(
      (await ideas.writeStudy(idea.id, 'chef', { text: 'Étapes', by: 'A', teams })).study?.teams,
    ).toEqual(teams);
    const done = await ideas.writeStudy(idea.id, 'critique', { text: 'À creuser', by: 'Critique' });
    expect(done.status).toBe('etudiee');
    expect(done.study?.written.critique).toMatchObject({ text: 'À creuser', by: 'Critique' });
    // A new study starts again, with the innovation part this time.
    const again = (await ideas.askStudy(idea.id, true)).study;
    expect(again?.parts).toContain('innovation');
    expect(again?.teams).toBeUndefined();
  });

  it('keeps the choices of the project to come, a new study included (ADR-0077)', async () => {
    const ideas = new Ideas(file);
    const { id } = await ideas.addIdea({ title: 'Club de lecture' });
    const plan = { name: 'club', template: 'web', tracking: 'jira', jira: 'CLUB' };
    await ideas.askStudy(id, false, { ...plan, teams: ['dev'] });
    expect((await new Ideas(file).idea(id)).plan).toEqual(plan);
    expect((await ideas.askStudy(id, true)).plan).toEqual(plan);
    await expect(ideas.askStudy(id, false, { ...plan, tracking: 'x' })).rejects.toThrow('Suivi');
  });
});

describe('the old ideas (ADR-0064)', () => {
  it('puts the board away for a new one, nothing deleted, and brings an idea back', async () => {
    const ideas = new Ideas(file);
    const club = await ideas.addNote({ text: 'Un avis par chapitre', idea: 'Club de lecture' });
    const loose = await ideas.addNote({ text: 'Sans idée' });
    const board = await ideas.archiveAll();
    expect(board.ideas.every((i) => i.archivedAt)).toBe(true);
    expect(board.notes.every((n) => n.archivedAt)).toBe(true);
    // Kept, with their post-its: a new board is empty only on screen.
    expect(board.notes.map((n) => n.id)).toEqual([club.id, loose.id]);

    // A new idea is of now; the old one comes back with its post-its, not the loose one.
    const now = await ideas.addIdea({ title: 'Site vitrine' });
    expect(now.archivedAt).toBeUndefined();
    const back = await ideas.restore(club.idea!);
    expect(back.archivedAt).toBeUndefined();
    const after = await new Ideas(file).board();
    expect(after.notes.find((n) => n.id === club.id)?.archivedAt).toBeUndefined();
    expect(after.notes.find((n) => n.id === loose.id)?.archivedAt).toBeDefined();
    await expect(ideas.restore('inconnue')).rejects.toThrow('Idée introuvable');
  });

  it('puts away an idea launched or refused, not one kept for later', async () => {
    const ideas = new Ideas(file);
    const later = await ideas.addIdea({ title: 'Plus tard' });
    const refused = await ideas.addIdea({ title: 'Non' });
    await ideas.addNote({ text: 'Pourquoi pas', idea: refused.id });
    expect((await ideas.decide(later.id, 'plus-tard')).archivedAt).toBeUndefined();
    expect((await ideas.decide(refused.id, 'refusee')).archivedAt).toBeDefined();
    const launched = await ideas.addIdea({ title: 'Oui' });
    expect((await ideas.decide(launched.id, 'lancee')).archivedAt).toBeDefined();
    expect((await ideas.board()).notes[0].archivedAt).toBeDefined();
  });
});
