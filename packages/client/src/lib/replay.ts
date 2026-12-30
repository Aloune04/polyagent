// The music of a project played again (ADR-0088): sets the steps of its history in time. No sound
// and no page here, so that it can be tested alone.

import type { ProjectScore } from '@multi-ide/shared';

/** Instruments heard together at most: beyond, they take turns. */
export const VOICES = 3;
const SHORTEST_S = 60;
const LONGEST_S = 180;
/** Bars an agent goes on after its last step, more softly. */
const LINGER = 6;
/** Bars between two green builds saluted: a long project would ring at every bar. */
const GREEN_EVERY = 4;

export interface ReplayBar {
  /** When the work heard was done. */
  at: number;
  /** Who plays (index in the players), which line, and whether it is heard for the first time. */
  parts: { who: number; line: string; fresh: boolean }[];
  /** A build to announce. */
  green?: boolean;
}

/** Length of a bar: three beats, a little livelier with more agents, 76 a minute at most. */
export const barSeconds = (players: number) => 180 / Math.min(76, 60 + players * 2);

/**
 * The steps, in their order, spread over one to three minutes. The hours without work are not
 * heard: only the order counts. Empty when there is nothing to play.
 */
export function arrange({ players, steps }: ProjectScore): ReplayBar[] {
  if (steps.length === 0) return [];
  const bar = barSeconds(players.length);
  const count = Math.min(
    Math.floor(LONGEST_S / bar),
    Math.max(Math.ceil(SHORTEST_S / bar), steps.length),
  );
  const bars: ReplayBar[] = [];
  /** Those who play, the last arrived first. */
  let playing: { who: number; lines: string[]; next: number; since: number }[] = [];
  let at = steps[0].at;
  let lastGreen = -GREEN_EVERY;
  let red = false;
  for (let b = 0; b < count; b++) {
    const begun = steps.slice(
      Math.ceil((b * steps.length) / count),
      Math.ceil(((b + 1) * steps.length) / count),
    );
    for (const { who, lines } of begun) {
      playing = playing.filter((p) => p.who !== who);
      playing.unshift({ who, lines, next: 0, since: b });
    }
    at = begun.at(-1)?.at ?? at;
    // Never a silence: the last one goes on until somebody else comes.
    playing = playing.filter((p, i) => i === 0 || b - p.since < LINGER);
    const parts = playing.slice(0, VOICES).map((p) => {
      const line = p.lines[p.next % Math.max(1, p.lines.length)] ?? players[p.who].name;
      return { who: p.who, line, fresh: p.next++ < Math.max(1, p.lines.length) };
    });
    const builds = begun.map((s) => s.green).filter((g) => g !== undefined);
    let green: boolean | undefined;
    if (builds.includes(false)) green = false;
    else if (builds.length > 0 && (red || b - lastGreen >= GREEN_EVERY)) green = true;
    if (green !== undefined) red = !green;
    if (green) lastGreen = b;
    bars.push({ at, parts, green });
  }
  return bars;
}
