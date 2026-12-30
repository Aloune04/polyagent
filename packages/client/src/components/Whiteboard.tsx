import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  NOTE_COLORS,
  type AgentInfo,
  type IdeaBoard,
  type IdeaNote,
  type NoteColor,
  type StudyPart,
  type WhiteboardIdea,
} from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { Markdown } from './Markdown';
import { StudyProgress } from './StudyProgress';

const PART_NAMES: Record<StudyPart, string> = {
  chef: t('Étapes, équipes, durée'),
  finances: t('Coût'),
  competences: t('Compétences'),
  innovation: t('Améliorations'),
  critique: t('Critique'),
};

const STATUS_NAMES: Record<WhiteboardIdea['status'], string> = {
  brouillon: t('Brouillon'),
  etude: t('Étude en cours'),
  etudiee: t('Étudiée'),
  'plus-tard': t('Gardée pour plus tard'),
  refusee: t('Refusée'),
  poc: t('POC en cours'),
  lancee: t('Projet lancé'),
};

/** Width of the list of ideas, slid by the person and kept by the browser. */
const LIST_WIDTH_KEY = 'polyagent.idees.largeur';
const LIST_MIN = 180;
/** What the post-its keep at least, beside the list. */
const CANVAS_MIN = 200;

function savedListWidth(): number {
  const saved = Number(localStorage.getItem(LIST_WIDTH_KEY));
  return Number.isFinite(saved) && saved >= LIST_MIN ? saved : 220;
}

/** A folder name from the title, as the server makes it: « Club de lecture » → club-de-lecture. */
function folderName(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const COLOR_NAMES: Record<NoteColor, string> = {
  jaune: t('Jaune'),
  rose: t('Rose'),
  bleu: t('Bleu'),
  vert: t('Vert'),
};

/** Width of a post-it, in pixels: a new one is centered on the screen with it. */
const NOTE_WIDTH = 180;

/** A hue for each idea, so its post-its stand out together. */
function ideaHue(index: number): number {
  return (index * 67 + 200) % 360;
}

/**
 * The whiteboard of ideas (ADR-0059): post-its laid freely before any project, moved with the
 * finger or the mouse, gathered into ideas. The directeur reads it and adds to it.
 */
export function Whiteboard({
  onClose,
  onGuide,
  initialFocus,
  agents,
}: {
  /** The agents of the Direction tab, who write the studies. */
  agents: AgentInfo[];
  /** The idea whose sheet is open at first. */
  initialFocus?: string;
  onClose: () => void;
  onGuide: (idea: WhiteboardIdea) => void;
}) {
  const [board, setBoard] = useState<IdeaBoard>({ notes: [], ideas: [] });
  const [error, setError] = useState<string>();
  const [newIdea, setNewIdea] = useState('');
  const [focus, setFocus] = useState(initialFocus);
  const canvasRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [listWidth, setListWidth] = useState(savedListWidth);
  /** The post-it being dragged, and where: the board does not reload under the finger. */
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean }>(undefined);

  const load = useCallback(() => {
    if (drag.current) return;
    api.ideas().then(setBoard, (err: unknown) => setError(String(err)));
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  /** The post-it just added: it gets the focus when the reloaded board shows it, not before. */
  const pendingFocus = useRef<string>(undefined);
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const area = document.querySelector<HTMLTextAreaElement>(`[data-note="${id}"] textarea`);
    if (!area) return;
    pendingFocus.current = undefined;
    area.focus();
    area.select();
  }, [board]);

  const act = async (action: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    load();
  };

  const addNote = (x?: number, y?: number) => {
    const canvas = canvasRef.current;
    const at =
      x !== undefined && y !== undefined
        ? { x, y }
        : canvas
          ? {
              x: Math.max(0, canvas.scrollLeft + canvas.clientWidth / 2 - NOTE_WIDTH / 2),
              y: Math.max(0, canvas.scrollTop + canvas.clientHeight / 3),
            }
          : {};
    void act(async () => {
      const note = await api.addIdeaNote({
        text: t('Nouvelle idée'),
        ...at,
        ...(focus ? { idea: focus } : {}),
      });
      // Its text selected once it is on the board: the person types over it.
      pendingFocus.current = note.id;
    });
  };

  const setNote = (id: string, patch: Partial<IdeaNote>) =>
    setBoard((b) => ({ ...b, notes: b.notes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));

  const onGrab = (e: PointerEvent<HTMLElement>, note: IdeaNote) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: note.id, dx: e.clientX - note.x, dy: e.clientY - note.y, moved: false };
  };
  const onMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    d.moved = true;
    setNote(d.id, { x: Math.max(0, e.clientX - d.dx), y: Math.max(0, e.clientY - d.dy) });
  };
  const onDrop = () => {
    const d = drag.current;
    drag.current = undefined;
    if (!d?.moved) return;
    const note = board.notes.find((n) => n.id === d.id);
    if (note) void act(() => api.updateIdeaNote(note.id, { x: note.x, y: note.y }));
  };

  const focused = board.ideas.find((i) => i.id === focus);
  /** The study to follow: the idea open, else one being studied on the board. */
  const studied = [focused ?? board.ideas.find((i) => i.status === 'etude' && !i.archivedAt)].find(
    (i) => i?.status === 'etude',
  );
  // The board shows the ideas of now; the old ones wait in their section (ADR-0064).
  const ideas = board.ideas.filter((i) => !i.archivedAt);
  const notes = board.notes.filter((n) => !n.archivedAt);
  const oldIdeas = board.ideas.filter((i) => i.archivedAt);

  const resizeList = (width: number) => {
    const max = (bodyRef.current?.clientWidth ?? window.innerWidth) - CANVAS_MIN;
    const next = Math.round(Math.max(LIST_MIN, Math.min(width, Math.max(LIST_MIN, max))));
    setListWidth(next);
    localStorage.setItem(LIST_WIDTH_KEY, String(next));
  };

  const hueOf = (idea?: string) => {
    const index = board.ideas.findIndex((i) => i.id === idea);
    return index < 0 ? undefined : ideaHue(index);
  };

  return (
    <section
      className="whiteboard"
      data-testid="whiteboard"
      aria-label={t('Tableau blanc des idées')}
    >
      <header className="whiteboard-header">
        <strong>{t('Idées')}</strong>
        <button className="button" data-testid="add-note" onClick={() => addNote()}>
          {t('+ Post-it')}
        </button>
        <form
          className="whiteboard-new-idea"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newIdea.trim()) return;
            void act(async () => {
              const idea = await api.addIdea(newIdea.trim());
              setFocus(idea.id);
              setNewIdea('');
            });
          }}
        >
          <input
            aria-label={t('Nouvelle idée')}
            placeholder={t('Nouvelle idée…')}
            value={newIdea}
            onChange={(e) => setNewIdea(e.target.value)}
          />
          <button className="button-secondary" type="submit">
            {t('+ Idée')}
          </button>
        </form>
        <button className="icon-button" aria-label={t('Fermer le tableau blanc')} onClick={onClose}>
          ×
        </button>
      </header>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="whiteboard-body" ref={bodyRef}>
        <aside className="whiteboard-ideas" aria-label={t('Idées')} style={{ width: listWidth }}>
          <button
            className={`whiteboard-idea ${focus ? '' : 'active'}`}
            aria-pressed={!focus}
            onClick={() => setFocus(undefined)}
          >
            {t('Tous les post-its')} <small>{notes.length}</small>
          </button>
          {ideas.map((idea, i) => (
            <div key={idea.id} className="whiteboard-idea-row" data-testid="idea">
              <button
                className={`whiteboard-idea ${focus === idea.id ? 'active' : ''}`}
                aria-pressed={focus === idea.id}
                style={{ borderLeftColor: `hsl(${ideaHue(i)} 70% 50%)` }}
                onClick={() => setFocus(focus === idea.id ? undefined : idea.id)}
              >
                {idea.title} <small>{board.notes.filter((n) => n.idea === idea.id).length}</small>
              </button>
              <button
                className="link-button"
                aria-label={t('Renommer {title}', { title: idea.title })}
                title={t('Renommer')}
                onClick={() => {
                  const title = window.prompt(t('Nouveau titre'), idea.title);
                  if (title?.trim()) void act(() => api.updateIdea(idea.id, title.trim()));
                }}
              >
                ✎
              </button>
              <button
                className="link-button"
                aria-label={t('Supprimer l’idée {title}', { title: idea.title })}
                title={t('Supprimer l’idée (ses post-its restent)')}
                onClick={() => {
                  if (
                    window.confirm(
                      t('Supprimer l’idée « {title} » ? Ses post-its restent.', {
                        title: idea.title,
                      }),
                    )
                  ) {
                    if (focus === idea.id) setFocus(undefined);
                    void act(() => api.removeIdea(idea.id));
                  }
                }}
              >
                ×
              </button>
            </div>
          ))}
          {oldIdeas.length > 0 && (
            <details className="whiteboard-old" data-testid="old-ideas">
              <summary>
                {t('Anciennes idées')} <small>{oldIdeas.length}</small>
              </summary>
              {oldIdeas.map((idea) => (
                <button
                  key={idea.id}
                  className={`whiteboard-idea ${focus === idea.id ? 'active' : ''}`}
                  aria-pressed={focus === idea.id}
                  onClick={() => setFocus(focus === idea.id ? undefined : idea.id)}
                >
                  {idea.title} <small>{STATUS_NAMES[idea.status]}</small>
                </button>
              ))}
            </details>
          )}
          {ideas.length > 0 && (
            <button
              className="link-button"
              data-testid="archive-ideas"
              onClick={() => {
                if (window.confirm(t('Ranger toutes les idées dans « Anciennes idées » ?'))) {
                  setFocus(undefined);
                  void act(() => api.archiveIdeas());
                }
              }}
            >
              {t('Tableau neuf (ranger les idées)')}
            </button>
          )}
          {focused && (
            <IdeaSheet
              idea={focused}
              act={act}
              onLaunched={onClose}
              onGuide={() => onGuide(focused)}
            />
          )}
        </aside>
        <div
          className="whiteboard-splitter"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('Largeur de la liste des idées')}
          aria-valuenow={listWidth}
          aria-valuemin={LIST_MIN}
          tabIndex={0}
          data-testid="ideas-splitter"
          onPointerDown={(e) => {
            const left = bodyRef.current?.getBoundingClientRect().left ?? 0;
            e.currentTarget.setPointerCapture(e.pointerId);
            const move = (ev: globalThis.PointerEvent) => resizeList(ev.clientX - left);
            const target = e.currentTarget;
            const up = () => {
              target.removeEventListener('pointermove', move);
              target.removeEventListener('pointerup', up);
              target.removeEventListener('pointercancel', up);
            };
            target.addEventListener('pointermove', move);
            target.addEventListener('pointerup', up);
            target.addEventListener('pointercancel', up);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') resizeList(listWidth + 20);
            else if (e.key === 'ArrowLeft') resizeList(listWidth - 20);
            else return;
            e.preventDefault();
          }}
        />
        <div className="whiteboard-main">
          {studied && (
            <StudyProgress
              key={studied.id}
              idea={studied}
              agents={agents}
              partNames={PART_NAMES}
              onTerminals={onClose}
            />
          )}
          <div
            className="whiteboard-canvas"
            ref={canvasRef}
            onDoubleClick={(e) => {
              if (e.target !== e.currentTarget.firstElementChild) return;
              const box = e.currentTarget.getBoundingClientRect();
              const canvas = e.currentTarget;
              addNote(
                Math.max(0, e.clientX - box.left + canvas.scrollLeft - NOTE_WIDTH / 2),
                Math.max(0, e.clientY - box.top + canvas.scrollTop - 20),
              );
            }}
          >
            <div className="whiteboard-surface">
              {notes.length === 0 && (
                <p className="whiteboard-empty">
                  {t(
                    'Pose ici tes idées, avant même d’avoir un projet : « + Post-it », ou un double-clic.',
                  )}
                </p>
              )}
              {notes.map((note) => {
                const hue = hueOf(note.idea);
                const idea = board.ideas.find((i) => i.id === note.idea);
                return (
                  <article
                    key={note.id}
                    data-note={note.id}
                    data-testid="note"
                    className={`note note-${note.color} ${focus && note.idea !== focus ? 'dimmed' : ''}`}
                    style={{
                      left: note.x,
                      top: note.y,
                      ...(hue !== undefined ? { outline: `3px solid hsl(${hue} 70% 50%)` } : {}),
                    }}
                  >
                    <div
                      className="note-handle"
                      title={t('Déplacer')}
                      onPointerDown={(e) => onGrab(e, note)}
                      onPointerMove={onMove}
                      onPointerUp={onDrop}
                      onPointerCancel={onDrop}
                    >
                      <span>{idea ? idea.title : note.author ? t('Directeur') : '⠿'}</span>
                      <button
                        className="note-remove"
                        aria-label={t('Supprimer ce post-it')}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => void act(() => api.removeIdeaNote(note.id))}
                      >
                        ×
                      </button>
                    </div>
                    <textarea
                      aria-label={t('Texte du post-it')}
                      defaultValue={note.text}
                      onBlur={(e) => {
                        const text = e.target.value.trim();
                        if (text && text !== note.text) {
                          void act(() => api.updateIdeaNote(note.id, { text }));
                        }
                      }}
                    />
                    <footer className="note-footer">
                      {NOTE_COLORS.map((c) => (
                        <button
                          key={c}
                          className={`note-color note-${c} ${note.color === c ? 'active' : ''}`}
                          aria-label={t('Couleur {color}', { color: COLOR_NAMES[c] })}
                          onClick={() => void act(() => api.updateIdeaNote(note.id, { color: c }))}
                        />
                      ))}
                      <select
                        aria-label={t('Idée du post-it')}
                        value={note.idea ?? ''}
                        onChange={(e) =>
                          void act(() =>
                            api.updateIdeaNote(note.id, { idea: e.target.value || null }),
                          )
                        }
                      >
                        <option value="">{t('Sans idée')}</option>
                        {ideas.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.title}
                          </option>
                        ))}
                      </select>
                    </footer>
                  </article>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * The sheet of an idea (ADR-0059, part 2): its state, « Demander une étude », and each part of
 * its study as its agent wrote it.
 */
function IdeaSheet({
  onGuide,
  idea,
  act,
  onLaunched,
}: {
  onGuide: () => void;
  idea: WhiteboardIdea;
  act: (action: () => Promise<unknown>) => Promise<void>;
  /** A POC or a launch decided: the board closes on the directeur (ADR-0065). */
  onLaunched: () => void;
}) {
  const [innovation, setInnovation] = useState(false);
  const study = idea.study;
  return (
    <section
      className="idea-sheet"
      data-testid="idea-sheet"
      aria-label={t('Fiche de {title}', { title: idea.title })}
    >
      <h3>{idea.title}</h3>
      <p className="idea-status">{STATUS_NAMES[idea.status]}</p>
      {idea.archivedAt && (
        <button
          className="button-secondary"
          data-testid="restore-idea"
          onClick={() => void act(() => api.restoreIdea(idea.id))}
        >
          {t('Ressortir sur le tableau')}
        </button>
      )}
      <label className="idea-innovation">
        <input
          type="checkbox"
          checked={innovation}
          onChange={(e) => setInnovation(e.target.checked)}
        />
        {t('Avec l’innovation (améliorations, concurrents)')}
      </label>
      <button
        className="button"
        data-testid="ask-study"
        onClick={() => {
          if (
            study &&
            !window.confirm(t('Relancer l’étude ? Les parties déjà écrites seront remplacées.'))
          ) {
            return;
          }
          void act(() => api.askStudy(idea.id, innovation));
        }}
      >
        {study ? t('Relancer l’étude') : t('Demander une étude')}
      </button>
      <Decision idea={idea} act={act} onLaunched={onLaunched} onGuide={onGuide} />
      {study?.parts.map((part) => {
        const written = study.written[part];
        return (
          <article key={part} className="idea-part" data-testid="idea-part">
            <h4>
              {PART_NAMES[part]}{' '}
              {written ? <small>· {written.by}</small> : <small>{t('· en cours…')}</small>}
            </h4>
            {written && <Markdown text={written.text} path="" onOpen={() => {}} />}
          </article>
        );
      })}
    </section>
  );
}

/**
 * The person's decision (ADR-0059, part 3): later, refused, a POC or the project launched. A POC
 * or a launch creates the repository and opens it; the directeur prepares it with the person, then
 * starts its chef de projet (ADR-0065).
 */
function Decision({
  onGuide,
  idea,
  act,
  onLaunched,
}: {
  onGuide: () => void;
  idea: WhiteboardIdea;
  act: (action: () => Promise<unknown>) => Promise<void>;
  onLaunched: () => void;
}) {
  const [template, setTemplate] = useState<'vide' | 'web'>('vide');
  const project = idea.decision?.project;
  if (project) {
    return (
      <p className="idea-project" data-testid="idea-project">
        {rich(idea.status === 'poc' ? 'POC {name} créé.' : 'Projet {name} créé.', {
          name: <strong>{project.name}</strong>,
        })}
      </p>
    );
  }
  const open = () => {
    const suggested = `${folderName(idea.title) || 'idee'}-poc`;
    const nom = window.prompt(
      t('Nom du dossier du POC (une équipe dev, une carte, un sprint court)'),
      suggested,
    );
    if (nom?.trim()) {
      void act(async () => {
        await api.decideIdea(idea.id, { choix: 'poc', nom: nom.trim(), modele: template });
        // The directeur takes over in the Direction tab: the board gives it the place.
        onLaunched();
      });
    }
  };
  return (
    <div className="idea-decision" data-testid="idea-decision">
      <strong>{t('Ta décision')}</strong>
      <div className="idea-decision-actions">
        <button className="button" onClick={onGuide}>
          {t('Lancer le projet')}
        </button>
        <button className="button-secondary" onClick={open}>
          {t('Faire un POC')}
        </button>
        <button
          className="button-secondary"
          onClick={() => void act(() => api.decideIdea(idea.id, { choix: 'plus-tard' }))}
        >
          {t('Plus tard')}
        </button>
        <button
          className="link-button"
          onClick={() => void act(() => api.decideIdea(idea.id, { choix: 'refuser' }))}
        >
          {t('Refuser')}
        </button>
      </div>
      <label>
        {t('Départ du POC')}{' '}
        <select
          aria-label={t('Départ du projet')}
          value={template}
          onChange={(e) => setTemplate(e.target.value as 'vide' | 'web')}
        >
          <option value="vide">{t('Vide (un README)')}</option>
          <option value="web">{t('Application web (React + Vite)')}</option>
        </select>
      </label>
    </div>
  );
}
