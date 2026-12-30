import fs from 'node:fs/promises';
import path from 'node:path';
import type { MetierDecision } from '@multi-ide/shared';

/** The business reference of a project (ADR-0052), relative to the repository. */
export const DECISIONS_FILE = 'docs/metier/decisions.md';

/**
 * The decisions of a `decisions.md`: one per `## D-012 …` heading, with its `- Équipe :`,
 * `- Source :` and `- Statut :` lines. A heading of another form is not a decision.
 */
export function parseDecisions(markdown: string): MetierDecision[] {
  const decisions: MetierDecision[] = [];
  let current: MetierDecision | undefined;
  for (const line of markdown.replace(/\r\n/g, '\n').split('\n')) {
    const heading = line.match(/^##\s+(D-\d{1,5})\b\s*[:.–-]?\s*(.*)$/i);
    if (heading) {
      current = {
        id: heading[1].toUpperCase(),
        title: heading[2].trim(),
        status: 'à valider',
        sourced: false,
      };
      decisions.push(current);
      continue;
    }
    if (/^#{1,2}\s/.test(line)) {
      current = undefined;
      continue;
    }
    if (!current) continue;
    const field = line.match(/^\s*[-*]\s*(équipe|equipe|source|statut)\s*:\s*(.*)$/i);
    if (!field) continue;
    const value = field[2].trim();
    const key = field[1].toLowerCase();
    if (key === 'source') {
      current.source = value || undefined;
      current.sourced = Boolean(value) && !/^(aucune?|non|none|-)$/i.test(value);
    } else if (key === 'statut') {
      current.status = value.toLowerCase() || 'à valider';
    } else {
      current.team = value.toLowerCase() || undefined;
    }
  }
  // Without a source, never more than « à valider ».
  for (const d of decisions) if (!d.sourced && /valid[ée]e/.test(d.status)) d.status = 'à valider';
  return decisions;
}

/** Reads `decisions.md` in a folder; none when it is missing. */
export async function readDecisions(folder: string): Promise<MetierDecision[]> {
  try {
    return parseDecisions(await fs.readFile(path.join(folder, DECISIONS_FILE), 'utf8'));
  } catch {
    return [];
  }
}

/** A decision names its team by its id or its name. */
export function ofTeam(d: MetierDecision, team: { id: string; name: string }): boolean {
  return d.team === team.id.toLowerCase() || d.team === team.name.toLowerCase();
}

const oneLine = (value: unknown, limit: number) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);

/**
 * Adds a decision at the end of a `decisions.md` (ADR-0080), always « à valider »: each value is
 * on the line of its own field, so that none can pass for another one (« Statut : validée »).
 */
export function appendDecision(
  markdown: string,
  number: number,
  input: { titre?: unknown; source?: unknown; detail?: unknown; team: string },
): { id: string; markdown: string } {
  const title = oneLine(input.titre, 200);
  if (!title) throw new Error('Il faut le titre de la décision');
  const id = `D-${String(number).padStart(3, '0')}`;
  const detail = oneLine(input.detail, 1500);
  const block = [
    `## ${id} ${title}`,
    '',
    `- Équipe : ${input.team}`,
    `- Source : ${oneLine(input.source, 500) || 'aucune'}`,
    '- Statut : à valider',
    ...(detail ? [`- Détail : ${detail}`] : []),
  ].join('\n');
  const before = markdown.replace(/\r\n/g, '\n').trimEnd() || '# Décisions métier';
  return { id, markdown: `${before}\n\n${block}\n` };
}

const DECIDED = /^(valid[ée]e|refus[ée]e|remplac[ée]e)/;

/**
 * The decisions of the base branch, with those still on agents' branches: one added or changed
 * there shows with its agent. A branch left behind never reopens what the person decided.
 */
export function projectDecisions(
  base: MetierDecision[],
  branches: { agent: string; decisions: MetierDecision[] }[],
): MetierDecision[] {
  const byId = new Map(base.map((d) => [d.id, d]));
  for (const { agent, decisions } of branches) {
    for (const d of decisions) {
      const known = byId.get(d.id);
      if (known && JSON.stringify({ ...known, agent: undefined }) === JSON.stringify(d)) continue;
      if (known?.title === d.title && DECIDED.test(known.status) && !DECIDED.test(d.status)) {
        continue;
      }
      byId.set(d.id, { ...d, agent });
    }
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id, 'fr', { numeric: true }));
}

/** Whether a decision still waits for the person. */
export function toDecide(d: MetierDecision): boolean {
  return !DECIDED.test(d.status);
}

/** A source that names nothing. */
const NO_SOURCE = /^(aucune?|non|none|-)?$/i;

/**
 * Rewrites the status of a decision in a `decisions.md` (ADR-0052). Validated without a source,
 * its source becomes « décision de la personne ». Throws when the decision is not there.
 */
export function setDecisionStatus(
  markdown: string,
  id: string,
  status: 'validée' | 'refusée',
): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => /^##\s+(D-\d{1,5})\b/i.exec(l)?.[1].toUpperCase() === id);
  if (start < 0) throw new Error(`Décision introuvable : ${id}`);
  let end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  if (end < 0) end = lines.length;
  const fieldAt = (name: string) =>
    lines.findIndex(
      (l, i) => i > start && i < end && new RegExp(`^\\s*[-*]\\s*${name}\\s*:`, 'i').test(l),
    );
  if (status === 'validée') {
    const sourceAt = fieldAt('source');
    const source = sourceAt >= 0 ? lines[sourceAt].replace(/^\s*[-*]\s*source\s*:\s*/i, '') : '';
    if (NO_SOURCE.test(source.trim())) {
      const line = '- Source : décision de la personne';
      if (sourceAt >= 0) {
        lines[sourceAt] = line;
      } else {
        // At the head of its list of fields, or under the heading without one.
        const first = lines.findIndex((l, i) => i > start && i < end && /^\s*[-*]\s/.test(l));
        lines.splice(first >= 0 ? first : start + 1, 0, line);
      }
    }
  }
  const statusLine = `- Statut : ${status}`;
  const statusAt = fieldAt('statut');
  if (statusAt >= 0) {
    lines[statusAt] = statusLine;
  } else {
    let last = start;
    for (let i = start + 1; i < lines.length && !/^#{1,2}\s/.test(lines[i]); i++) {
      if (/^\s*[-*]\s/.test(lines[i])) last = i;
    }
    lines.splice(last + 1, 0, statusLine);
  }
  return lines.join('\n');
}
