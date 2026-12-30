import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { AgentInfo, ExplorerEntry, ExplorerFile, ExplorerSearch } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';
import { explorerWindowUrl, type ExplorerPlace, type ExplorerSide } from '../lib/explorerPlace';
import { Markdown } from './Markdown';

// Monaco is several MB: load it only when a file is opened.
const CodeEditor = lazy(() => import('./CodeEditor'));

/** A file to show, asked from outside (the voice); `seq` changes for each request. */
export interface ExplorerRequest {
  file: string;
  agent?: string;
  line?: number;
  seq: number;
}

interface Props {
  agents: AgentInfo[];
  baseBranch: string;
  request?: ExplorerRequest;
  /** Changes each time Ctrl+P is pressed: the name search gets the focus. */
  searchSeq: number;
  /** Docked on a side, on the whole page, or alone in its own window. */
  place: ExplorerPlace;
  /** Width when docked on a side, in pixels. */
  width: number;
  onPlace?: (side: ExplorerSide) => void;
  /** `keep` false while the edge is dragged. */
  onWidth?: (width: number, keep?: boolean) => void;
  onClose: () => void;
}

const PLACES: { side: ExplorerSide; icon: string; label: string }[] = [
  { side: 'gauche', icon: '◧', label: t('À gauche (Ctrl+Alt+←)') },
  { side: 'droite', icon: '◨', label: t('À droite (Ctrl+Alt+→)') },
  { side: 'plein', icon: '▣', label: t('Plein écran (Ctrl+Alt+↑)') },
];
/** Narrower than this, the file hides the tree, as on a phone. */
const NARROW = 640;

type Folder = ExplorerEntry[] | { error: string };

const formatSize = (bytes: number) =>
  bytes < 1024
    ? t('{n} o', { n: bytes })
    : bytes < 1024 * 1024
      ? t('{n} Ko', { n: Math.round(bytes / 1024) })
      : t('{n} Mo', { n: (bytes / 1024 / 1024).toFixed(1) });

/**
 * The Fichiers panel (ADR-0047): the tree of the whole repository, on the base branch (read
 * only) or in an agent's worktree, a search by name (Ctrl+P) or in the content, and the file in
 * Monaco, a Markdown file laid out on demand. Nothing goes through an agent.
 */
export function FileExplorer({
  agents,
  baseBranch,
  request,
  searchSeq,
  place,
  width,
  onPlace,
  onWidth,
  onClose,
}: Props) {
  // '' is the base branch.
  const [source, setSource] = useState('');
  const agentId = source || undefined;
  const agent = agents.find((a) => a.id === source);
  // The folders read, for one source and one state of its changes (`key`).
  const [tree, setTree] = useState<{ key: string; folders: Record<string, Folder> }>({
    key: '',
    folders: {},
  });
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [inContent, setInContent] = useState(false);
  const [results, setResults] = useState<ExplorerSearch & { error?: string }>();
  const [opened, setOpened] = useState<{ file: string; line?: number }>();
  const [data, setData] = useState<ExplorerFile>();
  const [fileError, setFileError] = useState<string>();
  const [draft, setDraft] = useState<{ key: string; text: string }>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [preview, setPreview] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);
  // Under the top bar, whose height changes with the width: its « Fichiers » button stays usable.
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const bar = document.querySelector('.topbar');
    if (!bar) return;
    const measure = () => setTop(Math.max(0, bar.getBoundingClientRect().bottom));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  // A source gone (agent removed): back to the base branch.
  if (source && !agent) setSource('');

  // A request from the voice: its source, then the file.
  const [seenRequest, setSeenRequest] = useState<number>();
  if (request && request.seq !== seenRequest) {
    setSeenRequest(request.seq);
    setSource(request.agent ?? '');
    setOpened({ file: request.file, line: request.line });
  }

  const changedKey = agent?.changedFiles.join('|') ?? '';
  const treeKey = `${source}#${changedKey}`;
  const folders = tree.key === treeKey ? tree.folders : {};
  const loadFolder = (dir: string, key: string) => {
    const done = (folder: Folder) =>
      setTree((old) => ({
        key,
        folders: { ...(old.key === key ? old.folders : {}), [dir]: folder },
      }));
    api.explorerTree(dir, agentId).then(
      (read) => done(read.entries),
      (err: Error) => done({ error: err.message }),
    );
  };

  // Each source has its own tree: read again from the root, the open folders kept.
  useEffect(() => {
    for (const dir of ['', ...expanded]) loadFolder(dir, treeKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [treeKey]);

  useEffect(() => {
    searchRef.current?.focus();
    searchRef.current?.select();
  }, [searchSeq]);

  // The search, a little after the last key.
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api.explorerSearch(q, inContent, agentId).then(
        (r) => !cancelled && setResults(r),
        (err: Error) =>
          !cancelled && setResults({ hits: [], truncated: false, error: err.message }),
      );
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, inContent, agentId]);

  const fileKey = opened ? `${source}#${opened.file}` : '';
  const refreshKey = `${fileKey}#${agent?.build.run ?? 0}#${changedKey}`;
  useEffect(() => {
    if (!opened) return;
    let cancelled = false;
    api.explorerFile(opened.file, agentId).then(
      (f) => {
        if (cancelled) return;
        setData(f);
        setFileError(undefined);
      },
      (err: Error) => {
        if (cancelled) return;
        setData(undefined);
        setFileError(err.message);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const toggle = (dir: string) => {
    const next = new Set(expanded);
    if (next.has(dir)) next.delete(dir);
    else {
      next.add(dir);
      if (!folders[dir]) loadFolder(dir, treeKey);
    }
    setExpanded(next);
  };

  const open = (file: string, line?: number) => {
    setOpened({ file, line });
    setSaveError(undefined);
  };

  const ownDraft = draft?.key === fileKey ? draft.text : undefined;
  const dirty = ownDraft !== undefined && ownDraft !== data?.content;
  const save = async () => {
    if (!agentId || !opened || ownDraft === undefined || !dirty) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      setData(await api.explorerSave(agentId, opened.file, ownDraft));
      setDraft(undefined);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const renderFolder = (dir: string, depth: number): ReactNode => {
    const folder = folders[dir];
    if (folder === undefined) {
      return (
        <li className="explorer-note" style={{ paddingLeft: depth * 14 + 8 }}>
          {t('Chargement…')}{' '}
        </li>
      );
    }
    if ('error' in folder) {
      return (
        <li className="explorer-note form-error" style={{ paddingLeft: depth * 14 + 8 }}>
          {folder.error}
        </li>
      );
    }
    return folder.map((entry) => {
      const isOpen = expanded.has(entry.path);
      return (
        <li key={entry.path}>
          <button
            type="button"
            className={`explorer-row ${opened?.file === entry.path ? 'selected' : ''}`}
            style={{ paddingLeft: depth * 14 + 8 }}
            aria-expanded={entry.kind === 'dossier' ? isOpen : undefined}
            title={
              entry.kind === 'fichier' && entry.size !== undefined
                ? formatSize(entry.size)
                : entry.path
            }
            onClick={() => (entry.kind === 'dossier' ? toggle(entry.path) : open(entry.path))}
          >
            <span className="explorer-icon" aria-hidden>
              {entry.kind === 'dossier' ? (isOpen ? '▾' : '▸') : ''}
            </span>
            <span className="explorer-name">{entry.name}</span>
            {entry.changed && (
              <span
                className="schema-changed"
                title={t('modifié par l’agent')}
                aria-label={t('modifié')}
              />
            )}
          </button>
          {entry.kind === 'dossier' && isOpen && <ul>{renderFolder(entry.path, depth + 1)}</ul>}
        </li>
      );
    });
  };

  const isMarkdown = opened && /\.(md|markdown)$/i.test(opened.file);
  const readOnly = !agentId;
  const docked = place === 'gauche' || place === 'droite';
  const narrow = docked && width < NARROW;

  /** The panel alone in a window, on the file opened: placed with Win + arrow. */
  const popOut = () => {
    const url = explorerWindowUrl(opened?.file, agentId);
    window.open(url, `polyagent-fichiers-${Date.now()}`, 'popup,width=1000,height=900');
    onClose();
  };

  /** Dragging the inner edge sets the width, kept when the drag ends. */
  const startResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!onWidth) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const widthAt = (x: number) => (place === 'droite' ? window.innerWidth - x : x);
    let last = width;
    const move = (ev: PointerEvent) => {
      last = widthAt(ev.clientX);
      onWidth(last, false);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      onWidth(last, true);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  return (
    <aside
      className={`explorer place-${place} ${opened ? 'with-file' : ''} ${narrow ? 'narrow' : ''}`}
      data-testid="file-explorer"
      data-place={place}
      aria-label={t('Fichiers')}
      style={{ top: place === 'fenetre' ? 0 : top, ...(docked ? { width } : {}) }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !(e.target as HTMLElement).closest('.file-editor')) onClose();
      }}
    >
      {docked && onWidth && (
        <div
          className="explorer-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('Largeur des fichiers')}
          title={t('Tirer pour changer la largeur')}
          data-testid="explorer-resize"
          onPointerDown={startResize}
        />
      )}
      <div className="explorer-side">
        <header className="explorer-header">
          <strong>{t('Fichiers')}</strong>
          <select
            aria-label={t('Ce qu’on regarde')}
            data-testid="explorer-source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setOpened(undefined);
              setData(undefined);
            }}
          >
            <option value="">{t('{branch} (lecture seule)', { branch: baseBranch })}</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.branch}
              </option>
            ))}
          </select>
          {onPlace && (
            <div className="explorer-places" role="group" aria-label={t('Place des fichiers')}>
              {PLACES.map((p) => (
                <button
                  key={p.side}
                  type="button"
                  className="icon-button"
                  aria-label={p.label}
                  title={p.label}
                  aria-pressed={place === p.side}
                  data-testid={`explorer-place-${p.side}`}
                  onClick={() => onPlace(p.side)}
                >
                  {p.icon}
                </button>
              ))}
              <button
                type="button"
                className="icon-button"
                aria-label={t('Ouvrir dans une fenêtre')}
                title={t('Ouvrir dans une fenêtre, à placer avec Win + flèche')}
                data-testid="explorer-pop-out"
                onClick={popOut}
              >
                ⧉
              </button>
            </div>
          )}
          <button
            className="icon-button"
            aria-label={t('Fermer les fichiers')}
            title={t('Fermer (Ctrl+Alt+↓)')}
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div className="explorer-search">
          <input
            ref={searchRef}
            type="search"
            data-testid="explorer-search"
            placeholder={
              inContent ? t('Chercher dans le contenu') : t('Chercher un fichier (Ctrl+P)')
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results?.hits[0]) {
                open(results.hits[0].path, results.hits[0].line);
              }
              if (e.key === 'Escape' && query) {
                e.stopPropagation();
                setQuery('');
              }
            }}
          />
          <label
            className="explorer-content-toggle"
            title={t('Chercher dans le contenu (git grep)')}
          >
            <input
              type="checkbox"
              checked={inContent}
              onChange={(e) => setInContent(e.target.checked)}
            />
            {t('contenu')}{' '}
          </label>
        </div>
        {query.trim() && results ? (
          <ul className="explorer-results" data-testid="explorer-results">
            {results.error && <li className="explorer-note form-error">{results.error}</li>}
            {!results.error && results.hits.length === 0 && (
              <li className="explorer-note">{t('Aucun résultat.')}</li>
            )}
            {results.hits.map((hit) => (
              <li key={`${hit.path}:${hit.line ?? ''}`}>
                <button
                  type="button"
                  className="explorer-row"
                  onClick={() => open(hit.path, hit.line)}
                >
                  <span className="explorer-name">
                    {hit.path}
                    {hit.line !== undefined && <span className="hint">:{hit.line}</span>}
                  </span>
                  {hit.text && <code className="explorer-hit">{hit.text}</code>}
                </button>
              </li>
            ))}
            {results.truncated && (
              <li className="explorer-note">{t('Les premiers résultats seulement : précisez.')}</li>
            )}
          </ul>
        ) : (
          <ul className="explorer-tree" data-testid="explorer-tree">
            {renderFolder('', 0)}
          </ul>
        )}
      </div>
      {opened && (
        <section
          className="explorer-file file-view"
          aria-label={t('Fichier {file}', { file: opened.file })}
        >
          <header className="file-header">
            <button
              type="button"
              className="icon-button explorer-back"
              aria-label={t('Revenir aux fichiers')}
              onClick={() => setOpened(undefined)}
            >
              ←
            </button>
            <code className="file-path" data-testid="explorer-file-path">
              {opened.file}
            </code>
            {data?.changed && (
              <span className="schema-changed-label">{t('modifié par l’agent')}</span>
            )}
            {isMarkdown && data?.content !== undefined && (
              <button
                type="button"
                className="button-secondary file-save"
                aria-pressed={preview}
                data-testid="explorer-preview"
                onClick={() => setPreview((p) => !p)}
              >
                {preview ? t('Code') : t('Aperçu')}
              </button>
            )}
            {readOnly ? (
              <span className="hint">{t('lecture seule')}</span>
            ) : (
              <button
                className="button-secondary file-save"
                disabled={!dirty || saving}
                title={t('Enregistrer dans la branche de l’agent (Ctrl+S)')}
                onClick={() => void save()}
              >
                {saving ? t('Enregistrement…') : dirty ? t('Enregistrer') : t('Enregistré')}
              </button>
            )}
          </header>
          {saveError && <p className="form-error file-message">{saveError}</p>}
          {fileError ? (
            <p className="empty">{fileError}</p>
          ) : !data || data.path !== opened.file ? (
            <p className="empty">{t('Chargement…')}</p>
          ) : data.content === undefined ? (
            <p className="empty">
              {data.binary
                ? t('Fichier binaire, {size} : il ne s’ouvre pas ici.', {
                    size: formatSize(data.size),
                  })
                : t('Fichier de plus de 1 Mo, {size} : il ne s’ouvre pas ici.', {
                    size: formatSize(data.size),
                  })}
            </p>
          ) : isMarkdown && preview ? (
            <div className="explorer-markdown" data-testid="explorer-markdown">
              <Markdown
                text={ownDraft ?? data.content}
                path={opened.file}
                onOpen={(f) => open(f)}
              />
            </div>
          ) : (
            <div className="file-editor">
              <Suspense fallback={<p className="empty">{t('Chargement de l’éditeur…')}</p>}>
                <CodeEditor
                  // i18n-ignore : editor model path, not shown
                  path={`fichiers/${source || baseBranch}/${opened.file}`}
                  value={ownDraft ?? data.content}
                  readOnly={readOnly}
                  line={opened.line}
                  onChange={(text) => setDraft({ key: fileKey, text })}
                  onSave={() => void save()}
                />
              </Suspense>
            </div>
          )}
        </section>
      )}
    </aside>
  );
}
