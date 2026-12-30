import fs from 'node:fs/promises';
import path from 'node:path';
import type { GuideDoc, GuideHit } from '@multi-ide/shared';
import { HttpError } from './agents.js';

/** Folders of Polyagent's repository whose Markdown files the guide reads. */
const FOLDERS = ['.', 'docs', 'docs/adr', 'packages/server/equipes/roles'];
/** Hits of one search, at most. */
const MAX_HITS = 30;

/**
 * The documentation of Polyagent itself (README, CHANGELOG, docs, ADR, role sheets), for the
 * guide of the Aide page (ADR-0028). Only these Markdown files can be read: never a path given
 * by the guide, never the settings or the projects' files.
 */
export class GuideDocs {
  constructor(private readonly root: string) {}

  async list(): Promise<GuideDoc[]> {
    const docs: GuideDoc[] = [];
    for (const folder of FOLDERS) {
      const names = await fs.readdir(path.join(this.root, folder)).catch(() => []);
      for (const name of names.filter((n) => n.endsWith('.md')).sort()) {
        const file = folder === '.' ? name : `${folder}/${name}`;
        const text = await fs.readFile(path.join(this.root, file), 'utf8').catch(() => '');
        docs.push({ path: file, title: titleOf(text, name) });
      }
    }
    return docs;
  }

  async read(wanted: string): Promise<string> {
    const docs = await this.list();
    const key = String(wanted ?? '').trim();
    const doc =
      docs.find((d) => d.path === key) ??
      docs.find((d) => path.posix.basename(d.path) === key) ??
      docs.find((d) => d.path.includes(key) && key.length >= 4);
    if (!doc) throw new HttpError(404, `Document introuvable : ${wanted}. Voir le sommaire.`);
    return fs.readFile(path.join(this.root, doc.path), 'utf8');
  }

  /** Lines holding every word asked for, with the section they are in. */
  async search(query: string): Promise<GuideHit[]> {
    const words = String(query ?? '')
      .toLowerCase()
      .split(/\s+/)
      .map(plain)
      .filter((w) => w.length >= 2);
    if (words.length === 0) throw new HttpError(400, 'Donnez un ou plusieurs mots à chercher');
    const hits: GuideHit[] = [];
    for (const doc of await this.list()) {
      const lines = (await fs.readFile(path.join(this.root, doc.path), 'utf8')).split('\n');
      let section = doc.title;
      lines.forEach((line, index) => {
        if (/^#{1,4}\s/.test(line)) section = line.replace(/^#+\s*/, '');
        const text = plain(line.toLowerCase());
        if (words.every((w) => text.includes(w))) {
          hits.push({ path: doc.path, line: index + 1, section, text: line.trim() });
        }
      });
    }
    return hits.slice(0, MAX_HITS);
  }
}

function titleOf(text: string, fallback: string): string {
  const heading = /^#\s+(.+)$/m.exec(text)?.[1];
  const name = /^nom:\s*(.+)$/m.exec(text)?.[1];
  return (heading ?? (name ? `Rôle : ${name}` : fallback)).trim();
}

/** Without accents, so that « tache » finds « tâche ». */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '');
}
