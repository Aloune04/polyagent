import { useEffect, useState } from 'react';
import type { ProjectSummary } from '@multi-ide/shared';
import { t } from '../lib/i18n';

export type ChefTone = 'working' | 'waiting' | 'stalled' | 'error' | 'idle';

export interface ChefLook {
  tone: ChefTone;
  /** A few words: « travaille », « attend ta réponse », « à l'arrêt depuis 3 min »… */
  label: string;
  /** Blocked: it waits for the person, its AI stopped, or the whole project stands still. */
  blocked: boolean;
}

/** How the chef de projet of a tab is doing (ADR-0030); undefined without a chef. */
export function chefLook(project: ProjectSummary, now = Date.now()): ChefLook | undefined {
  const { chef, stalledSince, paused } = project;
  if (!chef) return undefined;
  if (chef.state === 'error') return { tone: 'error', label: t('IA arrêtée'), blocked: true };
  if (chef.state === 'waiting')
    return { tone: 'waiting', label: t('attend ta réponse'), blocked: true };
  if (paused && chef.state === 'idle')
    return { tone: 'idle', label: t('en pause'), blocked: false };
  if (stalledSince) {
    const minutes = Math.max(1, Math.round((now - stalledSince) / 60_000));
    return {
      tone: 'stalled',
      label: t('à l’arrêt depuis {minutes} min', { minutes }),
      blocked: true,
    };
  }
  if (chef.state === 'starting') return { tone: 'working', label: t('démarre'), blocked: false };
  if (chef.state === 'working') return { tone: 'working', label: t('travaille'), blocked: false };
  return { tone: 'idle', label: t('au repos'), blocked: false };
}

interface Props {
  projects: ProjectSummary[];
  /** Shows a project's tab, its chef de projet in view. */
  onOpen: (project: ProjectSummary) => void;
}

/**
 * In the Direction tab: one line per project with what its chef de projet is doing, the
 * blocked ones first (waiting for an answer, AI stopped, project standing still), with its
 * question or last message.
 */
export function ChefsBoard({ projects, onOpen }: Props) {
  // The minutes of a standstill go on counting.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const rows = projects
    .filter((p) => !p.direction)
    .map((p) => ({ project: p, look: chefLook(p, now) }))
    .sort((a, b) => Number(Boolean(b.look?.blocked)) - Number(Boolean(a.look?.blocked)));
  if (rows.length === 0) return null;
  return (
    <section className="chefs-board" aria-label={t('Chefs de projet')} data-testid="chefs-board">
      {rows.map(({ project, look }) => (
        <button
          key={project.id}
          className="chefs-row"
          data-tone={look?.tone ?? 'idle'}
          data-testid="chefs-row"
          title={
            project.chef ? t('Aller à {name}', { name: project.chef.name }) : t('Aller à ce projet')
          }
          onClick={() => onOpen(project)}
        >
          <span className="strip-dot" aria-hidden="true" />
          <span className="chefs-project">{project.name}</span>
          <span className="chefs-state">
            {look ? `${project.chef!.name} ${look.label}` : t('pas de chef de projet')}
          </span>
          {project.chef?.text && (look?.blocked || look?.tone === 'idle') && (
            <span className="chefs-text">{t('« {text} »', { text: project.chef.text })}</span>
          )}
        </button>
      ))}
    </section>
  );
}
