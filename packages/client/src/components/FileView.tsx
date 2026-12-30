import { lazy, Suspense, useEffect, useState } from 'react';
import type { AgentInfo, FileResponse } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';

// Monaco is several MB: load it only when a file is opened.
const CodeEditor = lazy(() => import('./CodeEditor'));

interface Props {
  agent: AgentInfo;
  file: string;
  line?: number;
  onClose: () => void;
  /** Show the file as it was at this step of the agent's history (replay, read-only). */
  step?: number;
}

/**
 * A source file of the agent's worktree in the Monaco editor. Edits are saved into the
 * worktree (Ctrl+S or the button); the build then runs as for the agent's own edits.
 */
export function FileView({ agent, file, line, onClose, step }: Props) {
  const [data, setData] = useState<FileResponse>();
  const [error, setError] = useState<string>();
  // Unsaved text typed by the user, if any (it wins over the file on disk until saved).
  const [draft, setDraft] = useState<{ key: string; text: string }>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const readOnly = step !== undefined;
  const fileKey = `${agent.id}#${file}#${step ?? 'live'}`;
  const refreshKey = `${fileKey}#${agent.build.run}#${agent.build.stale}#${agent.changedFiles.join('|')}`;

  useEffect(() => {
    let cancelled = false;
    (step === undefined ? api.file(agent.id, file) : api.historyFile(agent.id, step, file)).then(
      (f) => {
        if (cancelled) return;
        setData(f);
        setError(undefined);
      },
      (err: Error) => {
        if (cancelled) return;
        setData(undefined);
        setError(err.message);
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);

  const ownDraft = draft?.key === fileKey ? draft.text : undefined;
  const dirty = ownDraft !== undefined && ownDraft !== data?.content;

  const save = async () => {
    if (readOnly || ownDraft === undefined || !dirty) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      setData(await api.saveFile(agent.id, file, ownDraft));
      setDraft(undefined);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="file-view"
      data-testid="file-view"
      data-focus-line={line}
      aria-label={t('Fichier {file}', { file })}
    >
      <header className="file-header">
        <code className="file-path">{file}</code>
        {data?.changed && <span className="schema-changed-label">{t("modifié par l'agent")}</span>}
        {readOnly ? (
          <span className="hint">{t('lecture seule (historique)')}</span>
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
        <button className="icon-button" aria-label={t('Fermer le fichier')} onClick={onClose}>
          ×
        </button>
      </header>
      {saveError && <p className="form-error file-message">{saveError}</p>}
      {error ? (
        <p className="empty">
          {
            // i18n-ignore : start of the server's message
            error.startsWith('Fichier introuvable')
              ? t('Ce fichier n’existe pas encore (à faire).')
              : error
          }
        </p>
      ) : data ? (
        <div className="file-editor">
          <Suspense fallback={<p className="empty">{t('Chargement de l’éditeur…')}</p>}>
            <CodeEditor
              path={file}
              value={ownDraft ?? data.content}
              readOnly={readOnly}
              line={line}
              onChange={(text) => setDraft({ key: fileKey, text })}
              onSave={() => void save()}
            />
          </Suspense>
        </div>
      ) : (
        <p className="empty">{t('Chargement…')}</p>
      )}
    </section>
  );
}
