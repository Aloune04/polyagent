import { useEffect, useState } from 'react';
import type { AgentInfo, PendingAgent, ProjectState, RoleInfo } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

/** How long the card stays once everyone is ready. */
const LINGER_MS = 8000;

interface Props {
  project?: ProjectState;
  agents: AgentInfo[];
  onSelect: (agent: AgentInfo) => void;
}

interface Row {
  key: string;
  name: string;
  role?: AgentInfo['role'];
  parent?: string;
  agent?: AgentInfo;
  /** Spinner while it is being created or starting. */
  busy: boolean;
  status: string;
  /** Needs an answer from the person. */
  ask: boolean;
}

/**
 * While agents are being created (the chef de projet and the chefs of the teams, then their
 * members), a card lists them by team with their function and where each one is: worktree,
 * first build, AI starting, at work. It stays a moment once everyone is ready.
 */
export function CreationProgress({ project, agents, onSelect }: Props) {
  const pending = project?.creating ?? [];
  const running = pending.length > 0 || agents.some((a) => a.starting);
  // An AI that did not start keeps the card open until it is started or removed.
  const failed = agents.some((a) => a.startError);
  const active = running || failed;
  // Agents that were already there when the creations began: only the new ones are listed.
  const [before, setBefore] = useState<Set<string>>();
  // Everyone is ready: the card stays a moment, then goes.
  const [ending, setEnding] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [roles, setRoles] = useState<RoleInfo[]>([]);

  if (active && !before) {
    setBefore(new Set(agents.filter((a) => !a.starting && !a.startError).map((a) => a.id)));
    setEnding(false);
    setDismissed(false);
  } else if (active && ending) {
    setEnding(false);
  } else if (!active && before && !ending) {
    setEnding(true);
  }

  useEffect(() => {
    if (!ending) return;
    const timer = setTimeout(() => {
      setBefore(undefined);
      setEnding(false);
    }, LINGER_MS);
    return () => clearTimeout(timer);
  }, [ending]);

  // The functions of the roles, read once the first creation starts.
  const loadRoles = Boolean(before) && roles.length === 0;
  useEffect(() => {
    if (loadRoles)
      api.roles().then(
        (r) => setRoles(r.roles),
        () => {},
      );
  }, [loadRoles]);

  if (!before || dismissed) return null;

  const rows = listRows(agents, pending, before);
  const groups = groupByTeam(rows);
  const ready = rows.filter((r) => !r.busy && !r.agent?.startError).length;
  const describe = (role?: AgentInfo['role']) => roles.find((r) => r.id === role?.id)?.description;

  return (
    <aside
      className="creation-card"
      data-testid="creation-progress"
      aria-live="polite"
      aria-label={t('Création de l’équipe')}
    >
      <header className="creation-header">
        <strong>
          {running
            ? t('Création de l’équipe en cours…')
            : failed
              ? t('Une IA n’a pas démarré')
              : t('L’équipe est prête')}
        </strong>
        <span className="creation-count">
          {t(ready > 1 ? '{ready}/{total} prêts' : '{ready}/{total} prêt', {
            ready,
            total: rows.length,
          })}
        </span>
        <button
          className="icon-button"
          aria-label={t('Masquer')}
          onClick={() => setDismissed(true)}
        >
          ×
        </button>
      </header>
      <div className={`creation-bar ${running ? 'creation-bar-running' : ''}`} aria-hidden="true" />
      <div className="creation-list">
        {groups.map(({ team, rows }) => (
          <section key={team}>
            <h4>{team}</h4>
            <ul>
              {rows.map((row) => (
                <li
                  key={row.key}
                  className={`creation-row ${row.ask ? 'creation-ask' : ''}`}
                  data-busy={row.busy}
                >
                  <span
                    className={
                      row.busy
                        ? 'spinner'
                        : row.agent?.startError
                          ? 'creation-failed'
                          : 'creation-done'
                    }
                    aria-hidden="true"
                  >
                    {row.busy ? '' : row.agent?.startError ? '!' : '✓'}
                  </span>
                  <div className="creation-text">
                    <button
                      className="creation-name"
                      disabled={!row.agent}
                      onClick={() => row.agent && onSelect(row.agent)}
                    >
                      {row.name}
                      {row.role && row.role.name !== row.name && <small> · {row.role.name}</small>}
                    </button>
                    <span className="creation-status">{row.status}</span>
                    {describe(row.role) && (
                      <span className="creation-function" title={describe(row.role)}>
                        {describe(row.role)}
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  );
}

/** New agents and the ones being created, with the chefs above them. */
function listRows(agents: AgentInfo[], pending: PendingAgent[], before: Set<string>): Row[] {
  const byId = new Map(agents.map((a) => [a.id, a]));
  const shown = new Set(
    agents.filter((a) => a.starting || a.startError || !before.has(a.id)).map((a) => a.id),
  );
  // The chef that creates them is listed too, so each one is seen under its chef.
  for (const p of pending) if (p.parent) shown.add(p.parent);
  for (const id of [...shown]) {
    for (let parent = byId.get(id)?.parent; parent; parent = byId.get(parent)?.parent) {
      shown.add(parent);
    }
  }
  const rows: Row[] = agents
    .filter((a) => shown.has(a.id))
    .map((agent) => ({
      key: agent.id,
      name: agent.name,
      role: agent.role,
      parent: agent.parent,
      agent,
      busy: Boolean(agent.starting),
      ...status(agent),
    }));
  pending.forEach((p, i) =>
    rows.push({
      key: `pending-${i}-${p.name}`,
      name: p.name,
      role: p.role,
      parent: p.parent,
      busy: true,
      status: t('en cours de création : copie du projet…'),
      ask: false,
    }),
  );
  return rows;
}

function status(agent: AgentInfo): { status: string; ask: boolean } {
  if (agent.starting === 'build')
    return { status: t('en cours de création : premier build…'), ask: false };
  if (agent.starting === 'ai') {
    return { status: t('démarrage de l’IA, lecture de ses consignes…'), ask: false };
  }
  if (agent.startError) return { status: t('l’IA n’a pas démarré : voir son terminal'), ask: true };
  if (agent.activity.state === 'waiting') {
    return { status: t('attend votre réponse dans son terminal'), ask: true };
  }
  return { status: agent.activity.state === 'working' ? t('au travail') : t('prêt'), ask: false };
}

/** Rows by team, the chef de projet first, each team's chef at the head of its team. */
function groupByTeam(rows: Row[]): { team: string; rows: Row[] }[] {
  const groups = new Map<string, Row[]>();
  const order = (row: Row) => (row.role?.leads === 'project' ? 0 : row.role?.leads ? 1 : 2);
  for (const row of [...rows].sort((a, b) => order(a) - order(b))) {
    const team =
      row.role?.leads === 'project'
        ? 'Coordination'
        : row.role?.team
          ? t('Équipe {name}', { name: row.role.team.name.replace(/^Équipe\s+/i, '') })
          : t('Sans équipe');
    groups.set(team, [...(groups.get(team) ?? []), row]);
  }
  return [...groups.entries()].map(([team, rows]) => ({ team, rows }));
}
