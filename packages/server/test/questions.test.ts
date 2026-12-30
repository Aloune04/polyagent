import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { QuestionStore } from '../src/questions.js';

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-questions-'));
  file = path.join(dir, 'state', 'questions.json');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('the questions kept on disk', () => {
  it('loses none of them when the server restarts', async () => {
    const store = new QuestionStore(file);
    await store.load();
    const first = await store.add('front', 'Quel port ?');
    await store.add('back', 'Quelle base ?');
    await store.markDelivered(first.id);

    const after = new QuestionStore(file);
    await after.load();
    expect(after.open().map((q) => q.text)).toEqual(['Quel port ?', 'Quelle base ?']);
    expect(after.openFor('front')).toMatchObject({ text: 'Quel port ?' });
    expect(after.openFor('front')?.deliveredAt).toBeGreaterThan(0);
    expect(after.openFor('back')?.deliveredAt).toBeUndefined();
  });

  it('closes every question of an agent that is answered, and forgets a removed agent', async () => {
    const store = new QuestionStore(file);
    await store.load();
    await store.add('front', 'Une ?');
    await store.add('front', 'Deux ?');
    await store.add('back', 'Trois ?');
    expect(await store.answer('front')).toBe(true);
    expect(await store.answer('front')).toBe(false);
    expect(store.open().map((q) => q.agent)).toEqual(['back']);

    await store.forget('back');
    const after = new QuestionStore(file);
    await after.load();
    expect(after.open()).toEqual([]);
  });

  it('starts empty when the file is missing or broken', async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{ pas du json');
    const store = new QuestionStore(file);
    await store.load();
    expect(store.open()).toEqual([]);
  });
});
