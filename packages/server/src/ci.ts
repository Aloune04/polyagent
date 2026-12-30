import fs from 'node:fs/promises';
import path from 'node:path';
import type { CiCheck, CiState } from '@multi-ide/shared';

/**
 * Continuous integration of the agents' branches (ADR-0044): a per-project setting, off by
 * default, and the reading of a commit's checks through the GitHub API. No webhook: the server
 * only listens on this PC (ADR 0010), so it asks every minute while a check runs.
 */

export function ciFile(statePath: string): string {
  return path.join(statePath, 'integration.json');
}

/** Whether the branches of the agents go to continuous integration. Off when unreadable. */
export async function readCiEnabled(statePath: string): Promise<boolean> {
  try {
    const raw = JSON.parse(await fs.readFile(ciFile(statePath), 'utf8')) as { enabled?: unknown };
    return raw.enabled === true;
  } catch {
    return false;
  }
}

export async function saveCiEnabled(statePath: string, enabled: boolean): Promise<void> {
  await fs.mkdir(statePath, { recursive: true });
  await fs.writeFile(ciFile(statePath), JSON.stringify({ enabled }, null, 2), { mode: 0o600 });
}

/** `owner/repo` of a GitHub remote (https or ssh), or nothing for another host. */
export function gitHubRepo(url: string | undefined): string | undefined {
  const match =
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(
      String(url ?? '').trim(),
    );
  return match ? `${match[1]}/${match[2]}` : undefined;
}

/** What the checks of a commit say, before Polyagent adds its own fields. */
export type CiReading = Pick<CiState, 'status' | 'failed' | 'total'>;

/** Reads the checks of a commit; `fetchImpl` and `api` are replaced in the tests. */
export type CiReader = (repo: string, sha: string) => Promise<CiReading>;

const FAILED = new Set(['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure']);

/**
 * The check runs and the commit statuses of a commit, as one result: `pending` while one runs,
 * `failure` when one failed (with their names and links), `success` when all passed, `none` when
 * the commit has none (yet).
 */
export function gitHubReader(
  token: () => string | undefined,
  fetchImpl: typeof fetch = fetch,
  api = 'https://api.github.com',
): CiReader {
  return async (repo, sha) => {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'polyagent',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const key = token();
    if (key) headers.Authorization = `Bearer ${key}`;
    const get = async <T>(route: string): Promise<T> => {
      const res = await fetchImpl(`${api}/repos/${repo}/commits/${sha}/${route}`, { headers });
      if (!res.ok) {
        throw new Error(
          res.status === 404 || res.status === 403
            ? `GitHub refuse la lecture des vérifications (${res.status}) : le jeton doit pouvoir lire « Checks » et « Commit statuses »`
            : `GitHub répond ${res.status}`,
        );
      }
      return (await res.json()) as T;
    };
    const [runs, combined] = await Promise.all([
      get<{
        check_runs?: {
          name: string;
          status: string;
          conclusion: string | null;
          html_url?: string;
        }[];
      }>('check-runs?per_page=100'),
      get<{ statuses?: { context: string; state: string; target_url?: string | null }[] }>(
        'status',
      ),
    ]);
    const checks: (CiCheck & { state: 'pending' | 'success' | 'failure' })[] = [
      ...(runs.check_runs ?? []).map((r) => ({
        name: r.name,
        url: r.html_url,
        state:
          r.status !== 'completed'
            ? ('pending' as const)
            : FAILED.has(r.conclusion ?? '')
              ? ('failure' as const)
              : ('success' as const),
      })),
      ...(combined.statuses ?? []).map((s) => ({
        name: s.context,
        url: s.target_url ?? undefined,
        state:
          s.state === 'pending'
            ? ('pending' as const)
            : s.state === 'success'
              ? ('success' as const)
              : ('failure' as const),
      })),
    ];
    const failed = checks
      .filter((c) => c.state === 'failure')
      .map(({ name, url }) => (url ? { name, url } : { name }));
    const status =
      checks.length === 0
        ? 'none'
        : checks.some((c) => c.state === 'pending')
          ? 'pending'
          : failed.length > 0
            ? 'failure'
            : 'success';
    return { status, failed, total: checks.length };
  };
}
