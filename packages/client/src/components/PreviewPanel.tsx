import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PREVIEW_PREFIX,
  REPLAY_PREFIX,
  type AgentInfo,
  type GraphNode,
  type HistoryFrame,
  type BoardState,
  type ProjectPlan,
} from '@multi-ide/shared';
import { shownProjectAddress } from '../lib/api';
import { t } from '../lib/i18n';
import type { AreaSize, SchemaKind, Views } from '../lib/views';
import { BuildBadge } from './BuildBadge';
import { FileView } from './FileView';
import { CloseIcon, FullIcon, MiniIcon, NormalIcon } from './Icons';
import { BoardView } from './BoardView';
import { MetierView } from './MetierView';
import { PlanView } from './PlanView';
import { ProjectSchema, SchemaView } from './SchemaView';
import { Timeline } from './Timeline';

const KINDS: { value: SchemaKind; label: string; title: string }[] = [
  {
    value: 'project',
    label: t('Projet'),
    title: t('Tout le projet et ce que chaque agent y change'),
  },
  { value: 'plan', label: t('Plan'), title: t('Les étapes du plan validé et où elles en sont') },
  {
    value: 'board',
    label: t('Tableau'),
    title: t('Le tableau agile : ce qui reste à faire, en cours, fini'),
  },
  {
    value: 'metier',
    label: t('Métier'),
    title: t('Les règles métier que vous avez validées'),
  },
  { value: 'agent', label: t('Agent'), title: t('Les fichiers de l’agent choisi') },
];

const AREAS = {
  schema: {
    name: t('Schéma'),
    shrink: t('Réduire le schéma'),
    shrinkHint: t('Réduire le schéma en petit carré'),
    beside: t('Remettre le schéma à côté des terminaux'),
    besideHint: t('Remettre le schéma à côté des terminaux (Échap)'),
    full: t('Afficher le schéma en plein écran'),
    fullHint: t('Afficher le schéma sur toute la page'),
    enlarge: t('Agrandir le schéma'),
    hide: t('Masquer le schéma'),
  },
  preview: {
    name: t('Aperçu'),
    shrink: t('Réduire l’aperçu'),
    shrinkHint: t('Réduire l’aperçu en petit carré'),
    beside: t('Remettre l’aperçu à côté des terminaux'),
    besideHint: t('Remettre l’aperçu à côté des terminaux (Échap)'),
    full: t('Afficher l’aperçu en plein écran'),
    fullHint: t('Afficher l’aperçu sur toute la page'),
    enlarge: t('Agrandir l’aperçu'),
    hide: t('Masquer l’aperçu'),
  },
} as const;
type Area = keyof typeof AREAS;

/** Small square, beside the terminals, or the whole page. */
function SizeButtons({
  area,
  size,
  onSize,
}: {
  area: Area;
  size: AreaSize;
  onSize: (size: AreaSize) => void;
}) {
  const texts = AREAS[area];
  return (
    <div className="size-buttons" data-testid={`${area}-size`} data-size={size}>
      <button
        className="icon-only"
        aria-label={texts.shrink}
        title={texts.shrinkHint}
        onClick={() => onSize('mini')}
      >
        <MiniIcon />
      </button>
      {size === 'full' ? (
        <button
          className="icon-only"
          aria-label={texts.beside}
          title={texts.besideHint}
          onClick={() => onSize('normal')}
        >
          <NormalIcon />
        </button>
      ) : (
        <button
          className="icon-only"
          aria-label={texts.full}
          title={texts.fullHint}
          onClick={() => onSize('full')}
        >
          <FullIcon />
        </button>
      )}
    </div>
  );
}

/** Title and buttons of a schema or preview shrunk to a small square. */
function MiniBar({
  area,
  onSize,
  onHide,
}: {
  area: Area;
  onSize: (size: AreaSize) => void;
  onHide: () => void;
}) {
  const texts = AREAS[area];
  return (
    <>
      <div className="mini-bar">
        <span>{texts.name}</span>
        <button
          className="icon-only"
          aria-label={texts.enlarge}
          title={texts.enlarge}
          onClick={() => onSize('normal')}
        >
          <FullIcon />
        </button>
        <button className="icon-only" aria-label={texts.hide} title={texts.hide} onClick={onHide}>
          <CloseIcon />
        </button>
      </div>
      {/* The whole square enlarges it too. */}
      <div className="mini-cover" title={texts.enlarge} onClick={() => onSize('normal')} />
    </>
  );
}

interface Selection {
  agentId: string;
  file: string;
  line?: number;
}

interface Props {
  agents: AgentInfo[];
  selectedId?: string;
  onSelect: (id: string) => void;
  onClose: () => void;
  /** Node to show (from a voice command); applied each time `seq` changes. */
  focus?: { agentId: string; file: string; seq: number };
  /** False when the project has no web app: nothing to preview. */
  webApp?: boolean;
  /** Schema and preview shown or hidden, and the kind of schema. */
  views: Views;
  onViews: (patch: Partial<Views>) => void;
  plan?: ProjectPlan;
  /** The agile board as last sent by the server (ADR-0050). */
  board?: BoardState;
  /** Changes when the page gets a whole new state: the board is read again. */
  generation?: number;
  baseCommits?: number;
}

/**
 * Schema and live preview, each shown or hidden on its own. The schema shows the whole
 * project, the validated plan as it runs, or one agent's files. An agent's schema and its
 * preview are linked both ways: clicking a node opens its file and outlines what it renders in
 * the preview; picking an element in the preview selects its node and opens the file at the
 * right line.
 */
export function PreviewPanel({
  agents,
  selectedId,
  onSelect,
  onClose,
  focus,
  webApp = true,
  views,
  onViews,
  plan,
  board,
  generation = 0,
  baseCommits,
}: Props) {
  const agent = agents.find((a) => a.id === selectedId) ?? agents[0];
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selection, setSelection] = useState<Selection>();
  const [picking, setPicking] = useState(false);
  const [found, setFound] = useState<number>();
  const [replay, setReplay] = useState(false);
  // Replay position: the chosen step (undefined = latest) and the frame it shows.
  const [step, setStep] = useState<number>();
  const [shown, setShown] = useState<{ agentId: string; frame: HistoryFrame }>();
  const [appliedFocus, setAppliedFocus] = useState(0);

  // A voice command asked for a node: select it, live view (the page shows both parts).
  if (focus && focus.seq !== appliedFocus) {
    setAppliedFocus(focus.seq);
    setSelection({ agentId: focus.agentId, file: focus.file });
    setFound(undefined);
    setReplay(false);
    setPicking(false);
  }

  const selected = selection?.agentId === agent?.id ? selection : undefined;
  const live = agent?.live;
  const isLive = live?.status === 'running';
  // The agent's own dev server, outside the sandboxed frame: the project's /api proxy works
  // there, so the app can reach its backend (sign-in, data).
  const tabUrl =
    isLive && live.port
      ? `${location.protocol}//${location.hostname}:${live.port}${live.url}`
      : undefined;
  const replayFrame = replay && shown?.agentId === agent?.id ? shown?.frame : undefined;
  const src = !agent
    ? undefined
    : replay
      ? replayFrame?.previewFrame !== undefined
        ? `${shownProjectAddress(REPLAY_PREFIX)}/${agent.id}/${replayFrame.previewFrame}/`
        : undefined
      : isLive
        ? live.url
        : agent.build.lastGoodAt
          ? `${shownProjectAddress(PREVIEW_PREFIX)}/${agent.id}/`
          : undefined;
  // The static fallback has no hot reload: remount the frame when a new build lands.
  const staticKey = replay
    ? `replay-${src}`
    : isLive
      ? 'live'
      : String(agent?.build.lastGoodAt ?? '');
  const shownStep = replay ? replayFrame?.index : undefined;

  const post = useCallback((msg: Record<string, unknown>) => {
    frameRef.current?.contentWindow?.postMessage({ source: 'multi-ide', ...msg }, '*');
  }, []);

  // Keep the preview's outline in sync with the selected node.
  useEffect(() => {
    post({ type: 'highlight', file: selected?.file ?? null });
  }, [post, selected?.file, src]);

  useEffect(() => {
    post({ type: 'pick', enabled: picking });
  }, [post, picking]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as {
        source?: string;
        type?: string;
        file?: string;
        line?: number;
        count?: number;
      };
      if (
        event.source !== frameRef.current?.contentWindow ||
        data?.source !== 'multi-ide-preview'
      ) {
        return;
      }
      if (data.type === 'ready') {
        // The page (re)loaded: restore the outline and pick mode.
        post({ type: 'highlight', file: selected?.file ?? null });
        post({ type: 'pick', enabled: picking });
      } else if (data.type === 'picked' && agent && data.file) {
        setPicking(false);
        setSelection({ agentId: agent.id, file: data.file, line: data.line });
      } else if (data.type === 'highlighted') {
        setFound(data.count);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [agent, picking, post, selected?.file]);

  const selectNode = (file: string, agentId = agent?.id) => {
    if (!agentId) return;
    setFound(undefined);
    setSelection({ agentId, file });
    if (agentId !== agent?.id) onSelect(agentId);
  };

  // Overview: a file an agent changes opens in that agent's copy; a file nobody wrote yet has
  // nothing to open.
  const selectProjectNode = (node: GraphNode) => {
    const changing = node.agents ?? [];
    const owner = changing.includes(agent?.id ?? '') ? agent?.id : changing[0];
    if (owner) return selectNode(node.id, owner);
    if (node.status !== 'todo') selectNode(node.id);
  };

  const { schema: showSchema, preview: showPreview, kind } = views;
  const schemaSize = showSchema ? views.schemaSize : undefined;
  const previewSize = showPreview ? views.previewSize : undefined;
  // One of them may take the whole page; the other one, if beside the terminals, waits behind.
  const full: Area | undefined =
    schemaSize === 'full' ? 'schema' : previewSize === 'full' ? 'preview' : undefined;
  const layout = full
    ? 'full'
    : schemaSize === 'normal' || previewSize === 'normal'
      ? 'docked'
      : 'floating';
  const areaClass = (area: Area, size: AreaSize | undefined) =>
    `area-${size}${full && full !== area && size === 'normal' ? ' area-behind' : ''}`;
  const schemaInHeader =
    schemaSize !== undefined && !areaClass('schema', schemaSize).includes('behind');
  const setSchemaSize = (size: AreaSize) => onViews({ schemaSize: size });
  const setPreviewSize = (size: AreaSize) => onViews({ previewSize: size });

  // Échap brings the page back to the terminals (unless a dialog is open above it).
  useEffect(() => {
    if (!full) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('[role="dialog"]')) return;
      onViews(full === 'schema' ? { schemaSize: 'normal' } : { previewSize: 'normal' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, onViews]);
  // Replay goes through one agent's history: its own schema.
  const shownKind: SchemaKind = replay ? 'agent' : kind;
  const layoutKey = `${showPreview}-${selected ? 'file' : 'nofile'}-${replay}`;

  return (
    <aside
      className="preview-panel"
      data-testid="preview-panel"
      data-schema={showSchema}
      data-preview={showPreview}
      data-layout={layout}
      data-mini={[schemaSize === 'mini' && 'schema', previewSize === 'mini' && 'preview']
        .filter(Boolean)
        .join(' ')}
    >
      <header className="preview-header">
        <div className="tabs" role="tablist" aria-label={t('Agents')}>
          {agents.map((a) => (
            <button
              key={a.id}
              role="tab"
              aria-selected={a.id === agent?.id}
              className={`tab ${a.id === agent?.id ? 'tab-active' : ''}`}
              onClick={() => {
                setStep(undefined);
                onSelect(a.id);
              }}
            >
              <span className={`dot dot-build-${a.build.status}`} />
              {a.name}
            </button>
          ))}
        </div>
        {agent && (
          <button
            className="button-secondary"
            aria-pressed={replay}
            title={t('Rejouer la construction de l’agent étape par étape')}
            onClick={() => {
              setReplay((r) => !r);
              setStep(undefined);
              setShown(undefined);
              setPicking(false);
            }}
          >
            {t('Historique')}
          </button>
        )}
        {schemaInHeader && (
          <div className="segmented" role="group" aria-label={t('Schéma')}>
            {KINDS.map((k) => (
              <button
                key={k.value}
                aria-pressed={shownKind === k.value}
                className={shownKind === k.value ? 'active' : ''}
                title={k.title}
                disabled={replay && k.value !== 'agent'}
                onClick={() => onViews({ kind: k.value })}
              >
                {k.label}
              </button>
            ))}
          </div>
        )}
        {schemaInHeader && schemaSize !== 'mini' && (
          <SizeButtons area="schema" size={schemaSize} onSize={setSchemaSize} />
        )}
        <button className="icon-button" aria-label={t('Masquer le panneau')} onClick={onClose}>
          ×
        </button>
      </header>

      <div className="panel-body">
        {showSchema && (
          <div
            className={`schema-area ${areaClass('schema', schemaSize)} ${
              selected && !['plan', 'board', 'metier'].includes(shownKind) ? 'with-file' : ''
            }`}
            data-testid="schema-area"
            data-kind={shownKind}
          >
            {schemaSize === 'mini' && (
              <MiniBar
                area="schema"
                onSize={setSchemaSize}
                onHide={() => onViews({ schema: false })}
              />
            )}
            {shownKind === 'metier' ? (
              <MetierView />
            ) : shownKind === 'board' ? (
              <BoardView
                live={board}
                generation={generation}
                agents={agents}
                onSelectAgent={(id) => {
                  setStep(undefined);
                  onSelect(id);
                }}
              />
            ) : shownKind === 'plan' ? (
              <PlanView
                plan={plan}
                agents={agents}
                selectedId={agent?.id}
                onSelectAgent={(id) => {
                  setStep(undefined);
                  onSelect(id);
                }}
                layoutKey={layoutKey}
              />
            ) : shownKind === 'project' ? (
              <ProjectSchema
                agents={agents}
                plan={plan}
                baseCommits={baseCommits}
                selectedFile={selected?.file}
                onSelect={selectProjectNode}
                layoutKey={layoutKey}
              />
            ) : agent ? (
              <SchemaView
                agent={agent}
                selectedFile={selected?.file}
                onSelect={(file) => selectNode(file)}
                layoutKey={layoutKey}
                step={replay ? shownStep : undefined}
              />
            ) : (
              <p className="empty schema-message">
                {t('Créez un agent pour voir ses fichiers, ou choisissez la vue Projet.')}
              </p>
            )}
            {agent && selected && !['plan', 'board', 'metier'].includes(shownKind) && (
              <FileView
                agent={agent}
                file={selected.file}
                line={selected.line}
                onClose={() => setSelection(undefined)}
                step={replay ? shownStep : undefined}
              />
            )}
          </div>
        )}
        {showPreview && !agent && (
          <div
            className={`preview-area ${areaClass('preview', previewSize)}`}
            data-testid="preview-area"
          >
            {previewSize === 'mini' ? (
              <MiniBar
                area="preview"
                onSize={setPreviewSize}
                onHide={() => onViews({ preview: false })}
              />
            ) : (
              <div className="preview-meta">
                <div className="preview-actions">
                  <SizeButtons area="preview" size={previewSize!} onSize={setPreviewSize} />
                </div>
              </div>
            )}
            <p className="empty">{t('Créez un agent pour voir son aperçu.')}</p>
          </div>
        )}
        {showPreview && agent && (
          <div
            className={`preview-area ${areaClass('preview', previewSize)}`}
            data-testid="preview-area"
          >
            {previewSize === 'mini' && (
              <MiniBar
                area="preview"
                onSize={setPreviewSize}
                onHide={() => onViews({ preview: false })}
              />
            )}
            <div className="preview-meta" data-testid="preview-meta">
              {replay ? (
                <span data-testid="replay-status">
                  {replayFrame
                    ? replayFrame.status === 'failed'
                      ? t(
                          'Replay : le build échoue à cette étape, l’aperçu montre la dernière version valide',
                        )
                      : t('Replay : version construite à cette étape')
                    : t('Replay')}
                </span>
              ) : (
                <>
                  <BuildBadge build={agent.build} />
                  <span data-testid="live-status" data-live={live?.status}>
                    {isLive
                      ? t('En direct')
                      : live?.status === 'starting'
                        ? t('Démarrage de l’aperçu live…')
                        : live?.status === 'error'
                          ? t('Aperçu live indisponible, dernière version construite')
                          : t('Dernière version construite')}
                  </span>
                  {agent.build.status === 'failed' && (
                    <span className="preview-warning">
                      {t('Le build échoue : l’aperçu garde la dernière version valide')}
                    </span>
                  )}
                </>
              )}
              {selected && found === 0 && (
                <span className="hint">{t('Rien d’affiché par ce fichier pour le moment')}</span>
              )}
              <div className="preview-actions">
                <button
                  className="button-secondary"
                  aria-pressed={picking}
                  disabled={!isLive || replay}
                  title={t('Cliquer ensuite sur un élément de l’aperçu pour retrouver son fichier')}
                  onClick={() => setPicking((p) => !p)}
                >
                  {picking ? t('Cliquez un élément…') : t('Pointer un élément')}
                </button>
                <button
                  className="button-secondary"
                  onClick={() => setReloadKey((k) => k + 1)}
                  disabled={!src}
                >
                  {t('Recharger')}
                </button>
                {tabUrl && !replay && (
                  <a
                    className="button-secondary"
                    data-testid="open-tab"
                    href={tabUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={t(
                      'Ouvrir l’application de l’agent dans un nouvel onglet, avec son backend',
                    )}
                  >
                    {t('Ouvrir dans un onglet')}
                  </a>
                )}
                <SizeButtons area="preview" size={previewSize!} onSize={setPreviewSize} />
              </div>
            </div>
            <div className="preview-body">
              {!webApp ? (
                <p className="empty" data-testid="no-web-app">
                  {t(
                    'Ce projet n’a pas d’application web (pas de package.json avec un script build) : rien à construire ni à prévisualiser. Les agents travaillent quand même sur leur branche ; « Diff et commit » montre ce qu’ils font.',
                  )}
                </p>
              ) : src ? (
                <iframe
                  ref={frameRef}
                  key={`${agent.id}-${staticKey}-${reloadKey}`}
                  className="preview-frame"
                  title={t('Aperçu de {name}', { name: agent.name })}
                  sandbox="allow-scripts allow-forms"
                  src={src}
                />
              ) : (
                <p className="empty">{t('Pas encore de version valide.')}</p>
              )}
            </div>
          </div>
        )}
        {replay && agent && (
          <Timeline
            key={agent.id}
            agent={agent}
            step={step}
            onStep={(next, frame) => {
              setStep(next);
              if (frame) setShown({ agentId: agent.id, frame });
            }}
          />
        )}
      </div>
    </aside>
  );
}
