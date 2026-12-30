import { useEffect, useState } from 'react';
import {
  STUDY_ROLES,
  type AgentInfo,
  type StudyPart,
  type WhiteboardIdea,
} from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { choiceName, saying } from '../lib/saying';

const trustChoice = (agent: AgentInfo) =>
  agent.activity.state === 'waiting' && agent.activity.menu
    ? (agent.activity.options ?? []).findIndex((o) => /^yes, i trust/i.test(o))
    : -1;

function elapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes} min ${String(seconds % 60).padStart(2, '0')}` : `${seconds} s`;
}

/**
 * The study being written, in the middle of the whiteboard (ADR-0078): each agent, what it does,
 * and its question answered here. The terminals are hidden by the board: an agent waiting there
 * would look at work.
 */
export function StudyProgress({
  idea,
  agents,
  partNames,
  onTerminals,
}: {
  idea: WhiteboardIdea;
  agents: AgentInfo[];
  partNames: Record<StudyPart, string>;
  onTerminals: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [small, setSmall] = useState(false);
  const [error, setError] = useState('');
  /** Questions answered, by their time: not twice while the terminal catches up. */
  const [answered, setAnswered] = useState<Record<string, number>>({});
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const study = idea.study;
  if (!study) return null;

  const rows = study.parts.map((part) => ({
    part,
    written: study.written[part],
    agent: agents.find((a) => a.role?.id === STUDY_ROLES[part]),
  }));
  const done = rows.filter((r) => r.written).length;
  const pending = (agent: AgentInfo) =>
    agent.activity.state === 'waiting' && answered[agent.id] !== agent.activity.since;
  const waiting = rows.flatMap((r) => (!r.written && r.agent && pending(r.agent) ? [r.agent] : []));
  const untrusted = waiting.filter((a) => trustChoice(a) >= 0);

  const answer = async (agent: AgentInfo, text: string) => {
    setError('');
    setAnswered((all) => ({ ...all, [agent.id]: agent.activity.since }));
    try {
      await api.message(agent.id, text);
    } catch (err) {
      setAnswered((all) => ({ ...all, [agent.id]: 0 }));
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // A restart of Polyagent leaves the agents asleep, their part still to write.
  const wake = async (agent: AgentInfo) => {
    setError('');
    try {
      await api.wake(agent.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <section
      className={`study-progress ${small ? 'small' : ''}`}
      data-testid="study-progress"
      aria-label={t('Étude en cours')}
    >
      <header>
        <div>
          <h3>
            {waiting.length > 0
              ? waiting.length > 1
                ? t('{n} agents attendent votre réponse', { n: waiting.length })
                : t('{name} attend votre réponse', { name: waiting[0].name })
              : t('Vos agents étudient l’idée')}
          </h3>
          <small>
            {t(done > 1 ? '{done} parties sur {total}' : '{done} partie sur {total}', {
              done,
              total: rows.length,
            })}{' '}
            · {elapsed(now - study.askedAt)}
          </small>
        </div>
        <button className="link-button" aria-expanded={!small} onClick={() => setSmall(!small)}>
          {small ? t('Afficher') : t('Réduire')}
        </button>
      </header>
      <progress max={rows.length} value={done} aria-label={t('Parties écrites')} />
      {!small && (
        <>
          {untrusted.length > 1 && (
            <div className="study-trust">
              <p>
                {t(
                  'Claude Code demande une fois par dossier s’il peut y travailler. Polyagent vient de créer ces dossiers pour l’étude.',
                )}
              </p>
              <button
                className="button"
                onClick={() => {
                  for (const agent of untrusted) void answer(agent, String(trustChoice(agent) + 1));
                }}
              >
                {t('Faire confiance pour les {n} agents', { n: untrusted.length })}
              </button>
            </div>
          )}
          <ul>
            {rows.map(({ part, written, agent }) => {
              const asks = !written && agent && pending(agent);
              const state = written
                ? 'done'
                : asks
                  ? 'waiting'
                  : agent?.activity.state === 'idle' && !agent.starting
                    ? 'idle'
                    : 'working';
              return (
                <li key={part} data-state={state} data-testid="study-agent">
                  <span className="study-dot" aria-hidden="true">
                    {written ? '✓' : ''}
                  </span>
                  <div>
                    <strong>{agent?.name ?? partNames[part]}</strong>{' '}
                    <small>{partNames[part]}</small>
                    <p>
                      {written
                        ? t('Partie écrite, à lire dans la fiche de l’idée.')
                        : agent?.activity.state === 'waiting' && !asks
                          ? t('Réponse envoyée…')
                          : saying(agent)}
                    </p>
                    {!written && agent && (agent.sleep || agent.startError) && (
                      <div className="study-answers">
                        <button className="button-secondary" onClick={() => void wake(agent)}>
                          {agent.startError ? t('Relancer') : t('Réveiller')}
                        </button>
                      </div>
                    )}
                    {asks && (
                      <div className="study-answers">
                        {agent.activity.menu && agent.activity.options?.length ? (
                          agent.activity.options.map((option, i) => (
                            <button
                              key={option}
                              className="button-secondary"
                              onClick={() => void answer(agent, String(i + 1))}
                            >
                              {choiceName(option)}
                            </button>
                          ))
                        ) : (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const text = String(new FormData(e.currentTarget).get('text')).trim();
                              if (text) void answer(agent, text);
                            }}
                          >
                            <input
                              name="text"
                              aria-label={t('Réponse à {name}', { name: agent.name })}
                              placeholder={t('Votre réponse…')}
                              autoComplete="off"
                            />
                            <button className="button-secondary">{t('Répondre')}</button>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {error && <p role="alert">{error}</p>}
          <button className="link-button" onClick={onTerminals}>
            {t('Voir les terminaux')}
          </button>
        </>
      )}
    </section>
  );
}
