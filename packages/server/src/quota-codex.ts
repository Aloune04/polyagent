import fs from 'node:fs/promises';
import path from 'node:path';
import { noteUsage } from './moteurs.js';

// A Codex rollout carries the subscription counters in token_count events. Read a bounded
// tail only, never send the transcript to an agent, and skip partial lines still being written.
async function reading(file: string, now: number): Promise<boolean> {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const tail = Buffer.alloc(Math.min(size, 256 * 1024));
    const { bytesRead } = await handle.read(tail, 0, tail.length, size - tail.length);
    for (const line of tail.toString('utf8', 0, bytesRead).split('\n').reverse()) {
      if (!line.includes('token_count') || !line.includes('rate_limits')) continue;
      try {
        const { type, payload } = JSON.parse(line);
        const limits = payload?.rate_limits;
        if (
          type !== 'event_msg' ||
          payload?.type !== 'token_count' ||
          !limits ||
          (limits.limit_id && limits.limit_id !== 'codex')
        )
          continue;
        for (const entry of [limits.primary, limits.secondary]) {
          if (!entry) continue;
          noteUsage('codex', entry.window_minutes, entry.used_percent, entry.resets_at, now);
        }
        return true;
      } catch {
        // Incomplete JSON, try the previous sample.
      }
    }
    return false;
  } finally {
    await handle.close();
  }
}

const scans = new Map<string, { at: number; done: Promise<void> }>();

/** One shared ChatGPT login for all projects. Look again before assigning work. */
export function refreshCodexUsage(home: string, now = Date.now()): Promise<void> {
  const last = scans.get(home);
  if (last && now - last.at < 5000) return last.done;
  const done = latest(home, now).catch(() => {});
  scans.set(home, { at: now, done });
  return done;
}

async function latest(home: string, now: number): Promise<void> {
  const auth = await fs.stat(path.join(home, 'auth.json')).catch(() => undefined);
  const candidates: { file: string; time: number }[] = [];
  const day = new Date(now);
  // A weekly window can still be active from a previous day's session.
  for (let i = 0; i < 8; i++, day.setDate(day.getDate() - 1)) {
    const dir = path.join(
      home,
      'sessions',
      String(day.getFullYear()),
      String(day.getMonth() + 1).padStart(2, '0'),
      String(day.getDate()).padStart(2, '0'),
    );
    const files = await fs.readdir(dir).catch(() => []);
    for (const name of files
      .filter((n) => /^rollout-.*\.jsonl$/.test(n))
      .sort()
      .slice(-16)) {
      const file = path.join(dir, name);
      const time = (await fs.stat(file).catch(() => undefined))?.mtimeMs;
      if (time && time >= (auth?.mtimeMs ?? 0)) candidates.push({ file, time });
    }
  }
  for (const { file } of candidates.sort((a, b) => b.time - a.time).slice(0, 5)) {
    if (await reading(file, now).catch(() => false)) return;
  }
}
