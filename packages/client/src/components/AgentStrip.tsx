import { useEffect, useRef, useState } from 'react';
import type { AgentInfo } from '@multi-ide/shared';
import { t } from '../lib/i18n';

export type Tone = 'waiting' | 'error' | 'working' | 'ready' | 'idle';

const TONES: { tone: Tone; label: string }[] = [
  { tone: 'waiting', label: t('Attend ta réponse') },
  { tone: 'error', label: t('Erreur ou conflit') },
  { tone: 'working', label: t('Travaille') },
  { tone: 'ready', label: t('Prêt à fusionner') },
  { tone: 'idle', label: t('Au repos') },
];

export const STEPS = [t('Créé'), t('Modifie'), t('Build réussi'), t('Commité'), t('Fusionné')];

/** The color of an agent's dot: what it needs from you comes first. */
export function agentTone(agent: AgentInfo): { tone: Tone; label: string } {
  const { build, merge, activity } = agent;
  if (agent.sleep === 'attente') return { tone: 'idle', label: t('Attend un terminal') };
  if (agent.startError) return { tone: 'error', label: t('IA arrêtée') };
  if (agent.sleep === 'veille') return { tone: 'idle', label: t('En veille') };
  if (activity.state === 'waiting') return { tone: 'waiting', label: t('Attend ta réponse') };
  if (merge.conflicts.length > 0) return { tone: 'error', label: t('Conflit à résoudre') };
  if (build.status === 'failed' && !build.stale)
    return { tone: 'error', label: t('Erreur de build') };
  if (build.status === 'building' || build.stale || activity.state === 'working') {
    return { tone: 'working', label: t('Travaille') };
  }
  if (agent.commitsAhead > 0 && agent.changedFiles.length === 0 && build.status === 'success') {
    return { tone: 'ready', label: t('Prêt à fusionner') };
  }
  return { tone: 'idle', label: agentStep(agent) === 5 ? t('Fusionné') : t('Au repos') };
}

/** How far the agent's work went, from 1 (created) to 5 (merged). */
export function agentStep(agent: AgentInfo): number {
  const changed = agent.changedFiles.length > 0;
  const ahead = agent.commitsAhead > 0;
  if (agent.merge.lastMergedAt && !ahead && !changed) return 5;
  if (ahead && !changed) return 4;
  if ((changed || ahead) && agent.build.status === 'success' && !agent.build.stale) return 3;
  if (changed || ahead) return 2;
  return 1;
}

function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return t('à l’instant');
  const m = Math.round(s / 60);
  if (m < 60) return t('il y a {n} min', { n: m });
  return t('il y a {n} h', { n: Math.round(m / 60) });
}

/** Where a question asked on purpose (`poser_question`) stands. */
function askState(ask: NonNullable<AgentInfo['ask']>, now: number): string {
  const values = { ago: ago(ask.since, now) };
  if (!ask.delivered)
    return t('Question posée {ago}, pas encore remise à celui qui répond :', values);
  return ask.reminded
    ? t('Question posée {ago}, rappelée, toujours sans réponse :', values)
    : t('Question posée {ago}, sans réponse :', values);
}

/** Last thing that happened to the agent, for the tooltip. */
function lastEvent(agent: AgentInfo, now: number): string {
  const { build, activity } = agent;
  const events: [number, string][] = [
    [activity.since, agent.sleep ? t('Terminal libéré') : activityText(activity.state)],
  ];
  if (build.finishedAt) {
    events.push([
      build.finishedAt,
      build.status === 'success' ? t('Build réussi') : t('Build en échec'),
    ]);
  }
  if (agent.merge.lastMergedAt) events.push([agent.merge.lastMergedAt, t('Fusionné')]);
  const [at, text] = events.sort((a, b) => b[0] - a[0])[0];
  return `${text} ${ago(at, now)}`;
}

/** The command typed in the terminal, short enough for the tooltip. */
function shortCommand(command: string): string {
  return command.length > 48 ? `${command.slice(0, 47)}…` : command;
}

function isWorking(agent: AgentInfo): boolean {
  return agentTone(agent).tone === 'working';
}

/**
 * Whether an agent of the Direction tab shows its terminal: the directeur always, the others while
 * they work, wait for the person or failed. At rest or asleep, the strip still lists them.
 */
export function shownInDirection(agent: AgentInfo): boolean {
  if (agent.role?.leads === 'direction') return true;
  return !agent.sleep && ['working', 'waiting', 'error'].includes(agentTone(agent).tone);
}

/** Working agents before the others; the order of the rest is kept. */
export function workingFirst(a: AgentInfo, b: AgentInfo): number {
  return Number(isWorking(b)) - Number(isWorking(a));
}

/**
 * The agents by team, when some have one: the chef de projet first, then each team with its
 * chef first, then the agents without a team.
 */
export function teamGroups(agents: AgentInfo[]): { label?: string; agents: AgentInfo[] }[] {
  if (!agents.some((a) => a.role?.team || a.role?.leads)) {
    return [{ agents: [...agents].sort(workingFirst) }];
  }
  const groups = new Map<string, { label?: string; agents: AgentInfo[] }>([
    ['projet', { agents: [] }],
  ]);
  for (const agent of agents) {
    const { team, leads } = agent.role ?? {};
    const key = leads === 'project' ? 'projet' : (team?.id ?? 'seul');
    if (!groups.has(key)) {
      groups.set(key, { label: team?.name.replace(/^équipe\s+/i, ''), agents: [] });
    }
    groups.get(key)!.agents.push(agent);
  }
  // Agents without a team come last.
  const alone = groups.get('seul');
  groups.delete('seul');
  if (alone) groups.set('seul', alone);
  return [...groups.values()]
    .filter((g) => g.agents.length > 0)
    .map((g) => ({
      ...g,
      // Working agents first (their chef before them), then the others the same way.
      agents: [...g.agents].sort(
        (a, b) =>
          workingFirst(a, b) || Number(b.role?.leads === 'team') - Number(a.role?.leads === 'team'),
      ),
    }));
}

function activityText(state: AgentInfo['activity']['state']): string {
  if (state === 'waiting') return t('A posé une question');
  if (state === 'working') return t('Écrit dans son terminal');
  return t('Terminal calme');
}

interface Props {
  agents: AgentInfo[];
  selectedId?: string;
  onSelect: (agent: AgentInfo) => void;
}

/**
 * Overview of every agent at the top of the IDE: one dot per agent, colored by what it needs,
 * with its progress. Hover for the details, click to go to the agent. Scrolls sideways when
 * there are many agents.
 */
export function AgentStrip({ agents, selectedId, onSelect }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const [shown, setShown] = useState<{ id: string; left: number; top: number }>();
  // Which waiting agent the « attend ta réponse » counter goes to next.
  const nextWaiting = useRef(0);

  // Keeps the « il y a 2 min » of the tooltip current.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  if (agents.length === 0) return null;
  const tip = shown && agents.find((a) => a.id === shown.id);
  const waiting = agents.filter((a) => agentTone(a).tone === 'waiting');
  // With many agents some dots are out of sight: the counter goes to each waiting one in turn.
  const goToWaiting = () => {
    const agent = waiting[nextWaiting.current++ % waiting.length];
    document
      .querySelector(`[data-strip-agent="${agent.id}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    onSelect(agent);
  };
  const show = (agent: AgentInfo, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    setShown({
      id: agent.id,
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 300)),
      top: rect.bottom + 6,
    });
  };

  return (
    <nav className="agent-strip" aria-label={t('Avancement des agents')} data-testid="agent-strip">
      {waiting.length > 0 && (
        <button
          className="strip-alert"
          data-tone="waiting"
          data-testid="strip-waiting"
          title={t('Aller à l’agent qui attend ta réponse')}
          onClick={goToWaiting}
        >
          <span className="strip-dot" />
          {t(waiting.length > 1 ? '{n} attendent' : '{n} attend', { n: waiting.length })}
        </button>
      )}
      <ol>
        {teamGroups(agents).flatMap(({ label: team, agents: members }, index) => [
          ...(index > 0 || team
            ? [
                <li key={`team-${team ?? index}`} className="strip-team" aria-hidden>
                  {team}
                </li>,
              ]
            : []),
          ...members.map((agent) => {
            const { tone, label } = agentTone(agent);
            const step = agentStep(agent);
            return (
              <li key={agent.id}>
                <button
                  className={`strip-item ${agent.id === selectedId ? 'strip-selected' : ''}`}
                  data-tone={tone}
                  data-strip-agent={agent.id}
                  aria-label={t('{name} : {label}, étape {step} sur 5, {stepName}', {
                    name: agent.name,
                    label,
                    step,
                    stepName: STEPS[step - 1],
                  })}
                  onMouseEnter={(e) => show(agent, e.currentTarget)}
                  onFocus={(e) => show(agent, e.currentTarget)}
                  onMouseLeave={() => setShown(undefined)}
                  onBlur={() => setShown(undefined)}
                  onClick={() => onSelect(agent)}
                >
                  <span className="strip-dot" />
                  <span className="strip-name">{agent.name}</span>
                  <span className="strip-steps" aria-hidden>
                    {STEPS.map((s, i) => (
                      <span key={s} className={i < step ? 'done' : ''} />
                    ))}
                  </span>
                </button>
              </li>
            );
          }),
        ])}
      </ol>
      {tip && shown && (
        <div
          className="strip-tip"
          role="tooltip"
          data-testid="strip-tip"
          style={{ left: shown.left, top: shown.top }}
        >
          <strong>{tip.name}</strong>
          {tip.role && <span className="role-badge">{tip.role.name}</span>}{' '}
          <code>{tip.branch}</code>
          {tip.task && <p>{tip.task}</p>}
          <p data-tone={agentTone(tip).tone}>
            <span className="strip-dot" /> {agentTone(tip).label}
            {tip.activity.state === 'waiting' && tip.activity.question && (
              <q>{tip.activity.question}</q>
            )}
          </p>
          <ul className="strip-legend" data-testid="strip-legend" aria-label={t('Couleurs')}>
            {TONES.map((item) => (
              <li
                key={item.tone}
                data-tone={item.tone}
                className={item.tone === agentTone(tip).tone ? 'current' : ''}
              >
                <span className="strip-dot" />
                {item.label}
              </li>
            ))}
          </ul>
          {tip.ask && (
            <p data-testid="strip-ask">
              {askState(tip.ask, now)}
              <q>{tip.ask.text}</q>
              {tip.ask.held && (
                <span data-testid="strip-ask-held">
                  {t('En attente parce que {reason}.', { reason: tip.ask.held })}
                </span>
              )}
            </p>
          )}
          <p>
            {t('Étape {step} sur 5 : {stepName}', {
              step: agentStep(tip),
              stepName: STEPS[agentStep(tip) - 1],
            })}
          </p>
          <p className="hint">
            {lastEvent(tip, now)}
            {tip.command ? ` · ${shortCommand(tip.command)}` : ''}
          </p>
        </div>
      )}
    </nav>
  );
}
