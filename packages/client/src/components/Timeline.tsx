import { useEffect, useState } from 'react';
import type { AgentInfo, HistoryFrame } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';

const PLAY_INTERVAL_MS = 1000;

interface Props {
  agent: AgentInfo;
  /** Selected step, or undefined to follow the latest one. */
  step?: number;
  onStep: (step: number | undefined, frame?: HistoryFrame) => void;
}

/** Steps of an agent's construction, to replay them one by one or in a row. */
export function Timeline({ agent, step, onStep }: Props) {
  const [frames, setFrames] = useState<HistoryFrame[]>([]);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.history(agent.id).then(
      (h) => !cancelled && setFrames(h.frames),
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [agent.id, agent.historyLength]);

  const last = frames.length - 1;
  const current = step === undefined ? last : Math.min(step, last);
  const frame = frames[current];

  // Tell the panel which frame is shown (also when following the latest step).
  useEffect(() => {
    if (frame) onStep(step, frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame?.index, frame?.previewFrame, step]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      if (current >= last) setPlaying(false);
      else onStep(current + 1);
    }, PLAY_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [playing, current, last, onStep]);

  if (frames.length === 0) {
    return (
      <div className="timeline timeline-empty">{t('Aucune étape enregistrée pour le moment.')}</div>
    );
  }

  const go = (index: number) => {
    setPlaying(false);
    onStep(index >= last ? undefined : Math.max(0, index));
  };

  return (
    <div className="timeline" data-testid="timeline">
      <div className="timeline-controls">
        <button className="icon-button" aria-label={t('Première étape')} onClick={() => go(0)}>
          ⏮
        </button>
        <button
          className="icon-button"
          aria-label={t('Étape précédente')}
          onClick={() => go(current - 1)}
        >
          ◀
        </button>
        <button
          className="icon-button"
          aria-label={playing ? t('Pause') : t('Rejouer')}
          onClick={() => {
            if (!playing && current >= last) onStep(0);
            setPlaying((p) => !p);
          }}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button
          className="icon-button"
          aria-label={t('Étape suivante')}
          onClick={() => go(current + 1)}
        >
          ▶|
        </button>
        <button className="icon-button" aria-label={t('Dernière étape')} onClick={() => go(last)}>
          ⏭
        </button>
        {frame && (
          <span className="timeline-label" data-testid="timeline-label">
            <strong>{t('Étape {n}/{total}', { n: current + 1, total: frames.length })}</strong> ·{' '}
            {new Date(frame.at).toLocaleTimeString()} ·{' '}
            <span className={`timeline-kind kind-${frame.kind} status-${frame.status}`}>
              {frame.label}
            </span>
            {frame.files.length > 0 && <span className="hint"> · {frame.files.join(', ')}</span>}
          </span>
        )}
      </div>
      <div className="timeline-steps" role="group" aria-label={t('Étapes')}>
        {frames.map((f) => (
          <button
            key={f.index}
            data-testid="timeline-step"
            data-kind={f.kind}
            data-status={f.status}
            aria-label={t('Étape {n} : {label}', { n: f.index + 1, label: f.label })}
            aria-current={f.index === current}
            title={`${f.index + 1}. ${f.label}${f.files.length ? ` (${f.files.join(', ')})` : ''}`}
            className={`timeline-step kind-${f.kind} status-${f.status} ${f.index === current ? 'current' : ''}`}
            onClick={() => go(f.index)}
          />
        ))}
      </div>
    </div>
  );
}
