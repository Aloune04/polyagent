import type { ProjectSummary } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { chefLook } from './ChefsBoard';
import { CloseIcon } from './Icons';
import { TokenCounter } from './TokenCounter';

interface Props {
  projects: ProjectSummary[];
  /** The project shown in this page. */
  shownId?: string;
  onSelect: (project: ProjectSummary) => void;
  onClose: (project: ProjectSummary) => void;
  onAdd: () => void;
  /** Opens the Direction tab, or shows it. */
  onDirection: () => void;
}

/**
 * One tab per open project, the Direction tab first. A red dot: an AI of that project waits for
 * an answer. A chef de projet blocked (waiting for an answer, AI stopped, project standing
 * still) is written on its tab (ADR-0030). Each project keeps running in the background.
 */
export function ProjectTabs({ projects, shownId, onSelect, onClose, onAdd, onDirection }: Props) {
  const direction = projects.some((p) => p.direction);
  return (
    <nav className="project-tabs" aria-label={t('Projets ouverts')} data-testid="project-tabs">
      {!direction && projects.length > 0 && (
        <button
          className="project-tab-direction"
          data-testid="open-direction"
          title={t(
            'Ouvrir l’onglet Direction : un directeur suit tous les projets, reçoit les comptes rendus des chefs de projet et les demandes des agents',
          )}
          onClick={onDirection}
        >
          {t('Direction')}
        </button>
      )}
      <div role="tablist" className="project-tabs-list">
        {projects.map((p) => {
          const shown = p.id === shownId;
          const look = chefLook(p);
          const details = [
            look &&
              t(p.direction ? 'directeur {state}' : 'chef de projet {state}', {
                state: look.label,
              }),
            p.direction ? t('suit tous les projets') : (p.path ?? t('projet de démo')),
            t(p.agents > 1 ? '{n} agents' : '{n} agent', { n: p.agents }),
            p.working > 0 &&
              t(p.working > 1 ? '{n} agents au travail' : '{n} agent au travail', { n: p.working }),
            p.waiting > 0 &&
              t(
                p.waiting > 1
                  ? '{n} demandes en attente de réponse'
                  : '{n} demande en attente de réponse',
                { n: p.waiting },
              ),
            p.reports &&
              t(
                p.reports.count > 1
                  ? '{n} comptes rendus pas encore remis au directeur'
                  : '{n} compte rendu pas encore remis au directeur',
                { n: p.reports.count },
              ),
            p.port && t('port {port}', { port: p.port }),
            p.portConflict &&
              t('{file} dit {port}, déjà pris par {reason}', {
                file: p.portConflict.file,
                port: p.portConflict.port,
                reason: p.portConflict.reason,
              }),
            p.status === 'preparing' && t('préparation…'),
            p.status === 'error' && t('erreur'),
          ].filter(Boolean);
          return (
            <div
              key={p.id}
              className={`project-tab ${shown ? 'project-tab-shown' : ''} ${p.direction ? 'project-tab-is-direction' : ''}`}
            >
              <button
                role="tab"
                aria-selected={shown}
                title={details.join(' · ')}
                onClick={() => !shown && onSelect(p)}
              >
                {p.status === 'preparing' && <span className="spinner" aria-hidden="true" />}
                <span className="project-tab-name">{p.name}</span>
                {look?.blocked && (!p.direction || look.tone === 'error') && (
                  <span
                    className="project-tab-chef"
                    data-tone={look.tone}
                    data-testid="project-tab-chef"
                  >
                    {look.tone === 'waiting'
                      ? t('chef : attend')
                      : look.tone === 'error'
                        ? t(p.direction ? 'directeur : IA arrêtée' : 'chef : IA arrêtée')
                        : t('à l’arrêt')}
                  </span>
                )}
                {p.reports?.late && (
                  <span
                    className="project-tab-chef"
                    data-tone="error"
                    data-testid="project-tab-reports"
                  >
                    {t(
                      p.reports.count > 1
                        ? '{n} comptes rendus en retard'
                        : '{n} compte rendu en retard',
                      { n: p.reports.count },
                    )}
                  </span>
                )}
                {p.working > 0 && p.waiting === 0 && (
                  <span
                    className="project-tab-working"
                    aria-label={t('{n} au travail', { n: p.working })}
                    data-testid="project-tab-working"
                  />
                )}
                {p.waiting > 0 && (
                  <span
                    className="project-tab-waiting"
                    aria-label={t('{n} en attente', { n: p.waiting })}
                    data-testid="project-tab-waiting"
                  />
                )}
              </button>
              {projects.length > 1 && (
                <button
                  className="project-tab-close"
                  aria-label={t('Fermer {name}', { name: p.name })}
                  title={t('Fermer {name}', { name: p.name })}
                  onClick={() => onClose(p)}
                >
                  <CloseIcon />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="project-tab-add"
        data-testid="add-project"
        aria-label={t('Ouvrir un autre projet')}
        title={t('Ouvrir un autre projet dans un nouvel onglet : les autres continuent')}
        onClick={onAdd}
      >
        +
      </button>
      <TokenCounter />
    </nav>
  );
}
