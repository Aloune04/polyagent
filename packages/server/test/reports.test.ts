import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ReportQueue } from '../src/reports.js';

let dir: string;
let file: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'polyagent-reports-'));
  file = path.join(dir, 'data', 'comptes-rendus.json');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

describe('the reports kept for the directeur', () => {
  it('keeps them in order on disk until each one is told', async () => {
    const queue = new ReportQueue(file);
    await queue.load();
    await queue.push('Étape 1 finie');
    await queue.push('Étape 2 finie');

    const after = new ReportQueue(file);
    await after.load();
    expect(after.length).toBe(2);
    expect(after.first()).toBe('Étape 1 finie');

    await after.shift();
    const again = new ReportQueue(file);
    await again.load();
    expect(again.first()).toBe('Étape 2 finie');
    await again.shift();
    await again.shift();
    expect(again.length).toBe(0);
    expect(again.first()).toBeUndefined();
  });

  it('keeps when each report was kept, and dates an older file from its load', async () => {
    const queue = new ReportQueue(file);
    await queue.load();
    await queue.push('Un', 1000);
    await queue.push('Deux', 2000);
    const after = new ReportQueue(file);
    await after.load();
    expect(after.since()).toBe(1000);
    await after.shift();
    expect(after.since()).toBe(2000);

    await fs.writeFile(file, JSON.stringify({ reports: ['Ancien'] }));
    const before = Date.now();
    await after.load();
    expect(after.since()).toBeGreaterThanOrEqual(before);
  });

  it('starts empty when the file is missing or broken', async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, '{ pas du json');
    const queue = new ReportQueue(file);
    await queue.load();
    expect(queue.length).toBe(0);

    await fs.writeFile(file, JSON.stringify({ reports: ['ok', 3, null] }));
    await queue.load();
    expect(queue.first()).toBe('ok');
    expect(queue.length).toBe(1);
  });
});
