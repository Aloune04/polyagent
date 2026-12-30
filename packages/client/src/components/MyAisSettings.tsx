import { useEffect, useState, type FormEvent } from 'react';
import type { MyAi, MyAiAccess, MyAiKind, MyAiRequest, MyAisResponse } from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { ModelSelect } from './ModelSelect';

const ACCESS_NAMES: Record<MyAiAccess, string> = {
  abonnement: t('mon abonnement'),
  cle: t('une clé API'),
  local: t('sur ce PC'),
};

/**
 * « Mes IA » (ADR-0069): the AIs the agents may use, added one by one, each by its subscription
 * or a key. The order is the order of backup. Keys go to the keychain and are never shown back.
 */
export function MyAisSettings() {
  const [state, setState] = useState<MyAisResponse>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api.myAis().then(setState, (err: unknown) => setError(String(err)));
  }, []);

  const act = async (run: () => Promise<MyAisResponse>) => {
    setBusy(true);
    setError(undefined);
    try {
      setState(await run());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const move = (index: number, by: number) => {
    if (!state) return;
    const ids = state.ais.map((a) => a.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    void act(() => api.orderAis(ids));
  };

  return (
    <div className="settings-section my-ais" data-testid="my-ais">
      <h3>{t('Mes IA')}</h3>
      <p className="hint">
        {t(
          'Les IA que vos agents peuvent utiliser, par votre abonnement ou par une clé (gardée dans le trousseau du PC, jamais réaffichée). Les chefs choisissent parmi elles. L’ordre est celui du secours : une IA à court de quota passe la main à la suivante.',
        )}
      </p>
      {state && state.ais.length === 0 && <p className="hint">{t('Aucune IA pour le moment.')}</p>}
      <ol className="my-ais-list">
        {state?.ais.map((ai, index) => (
          <MyAiRow
            key={ai.id}
            ai={ai}
            first={index === 0}
            last={index === state.ais.length - 1}
            busy={busy}
            onMove={(by) => move(index, by)}
            onChange={(body) => act(() => api.updateAi(ai.id, body))}
            onRemove={() => void act(() => api.removeAi(ai.id))}
          />
        ))}
      </ol>
      {adding && state ? (
        <AddAi
          state={state}
          busy={busy}
          onCancel={() => setAdding(false)}
          onAdd={async (body) => {
            if (await act(() => api.addAi(body))) setAdding(false);
          }}
        />
      ) : (
        <button type="button" className="button-secondary" onClick={() => setAdding(true)}>
          {t('Ajouter une IA')}
        </button>
      )}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}

function MyAiRow({
  ai,
  first,
  last,
  busy,
  onMove,
  onChange,
  onRemove,
}: {
  ai: MyAi;
  first: boolean;
  last: boolean;
  busy: boolean;
  onMove: (by: number) => void;
  onChange: (body: MyAiRequest) => Promise<boolean>;
  onRemove: () => void;
}) {
  const [key, setKey] = useState('');
  return (
    <li className="my-ai" data-testid={`my-ai-${ai.id}`}>
      <div className="my-ai-head">
        <strong>{ai.name}</strong>
        <span className="hint">
          {' '}
          {t('par {access}', { access: ACCESS_NAMES[ai.access] })}
          {ai.hint ? t(', clé {hint}', { hint: ai.hint }) : ''}
          {ai.model ? t(', modèle {model}', { model: ai.model }) : ''}
          {t(' :')}{' '}
        </span>
        <span className={ai.ready ? 'my-ai-ready' : 'my-ai-not-ready'}>{ai.state}</span>
      </div>
      <div className="my-ai-actions">
        <button
          type="button"
          className="button-secondary"
          disabled={busy || first}
          aria-label={t('Monter {name}', { name: ai.name })}
          onClick={() => onMove(-1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="button-secondary"
          disabled={busy || last}
          aria-label={t('Descendre {name}', { name: ai.name })}
          onClick={() => onMove(1)}
        >
          ↓
        </button>
        <button
          type="button"
          className="button-secondary"
          disabled={busy}
          onClick={() => void onChange({ paused: !ai.paused })}
        >
          {ai.paused ? t('Reprendre') : t('Mettre en pause')}
        </button>
        <button
          type="button"
          className="button-secondary"
          disabled={busy}
          onClick={() => {
            if (window.confirm(t('Retirer {name} de vos IA ?', { name: ai.name }))) onRemove();
          }}
        >
          {t('Retirer')}
        </button>
      </div>
      {ai.access === 'cle' && (
        <form
          className="my-ai-key"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void onChange({ key }).then((ok) => ok && setKey(''));
          }}
        >
          <input
            type="password"
            aria-label={t('Clé de {name}', { name: ai.name })}
            value={key}
            placeholder={ai.key ? t('Nouvelle clé') : t('Collez la clé')}
            autoComplete="off"
            onChange={(e) => setKey(e.target.value)}
          />
          <button type="submit" className="button-secondary" disabled={busy || !key.trim()}>
            {ai.key ? t('Changer la clé') : t('Enregistrer la clé')}
          </button>
        </form>
      )}
      {ai.kind === 'ollama' && (
        <label className="my-ai-model">
          {t('Modèle')}
          <ModelSelect
            value={ai.model ?? ''}
            onChange={(model) => void onChange({ model })}
            sources={['ollama']}
            empty={null}
          />
        </label>
      )}
    </li>
  );
}

export function AddAi({
  state,
  busy,
  onAdd,
  onCancel,
}: {
  state: MyAisResponse;
  busy: boolean;
  onAdd: (body: MyAiRequest) => Promise<void>;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<MyAiKind>(state.kinds[0].kind);
  const info = state.kinds.find((k) => k.kind === kind)!;
  const [access, setAccess] = useState<MyAiAccess>(info.access[0]);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [url, setUrl] = useState('');
  const [model, setModel] = useState('');
  const chooseKind = (next: MyAiKind) => {
    setKind(next);
    setAccess(state.kinds.find((k) => k.kind === next)!.access[0]);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void onAdd({
      kind,
      access,
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(access === 'cle' && key.trim() ? { key: key.trim() } : {}),
      ...(info.urlEditable && url.trim() ? { url: url.trim() } : {}),
      ...(info.needsModel && model ? { model } : {}),
    });
  };
  return (
    <form className="form my-ai-add" data-testid="my-ai-add" onSubmit={submit}>
      <label>
        {t('IA')}
        <select
          aria-label={t('IA')}
          value={kind}
          onChange={(e) => chooseKind(e.target.value as MyAiKind)}
        >
          {state.kinds.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <p className="hint">{info.note}</p>
      {info.access.length > 1 && (
        <label>
          {t('Par')}
          <select
            aria-label={t('Par')}
            value={access}
            onChange={(e) => setAccess(e.target.value as MyAiAccess)}
          >
            {info.access.map((a) => (
              <option key={a} value={a}>
                {ACCESS_NAMES[a]}
              </option>
            ))}
          </select>
        </label>
      )}
      {access === 'cle' && (
        <label>
          {t('Clé API')}
          <input
            type="password"
            value={key}
            autoComplete="off"
            onChange={(e) => setKey(e.target.value)}
            placeholder={t('Collez la clé')}
          />
          {info.site && (
            <span className="hint">
              {' '}
              {rich('(à créer sur {site})', {
                site: (
                  <a href={info.site} target="_blank" rel="noreferrer">
                    {new URL(info.site).host}
                  </a>
                ),
              })}
            </span>
          )}
        </label>
      )}
      {info.urlEditable && (
        <label>
          {t('Adresse (facultatif)')}
          <input
            value={url}
            placeholder="http://localhost:11434"
            onChange={(e) => setUrl(e.target.value)}
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
      )}
      {info.needsModel && (
        <label>
          {t('Modèle')}
          <ModelSelect value={model} onChange={setModel} sources={['ollama']} empty={null} />
        </label>
      )}
      <label>
        {t('Nom (facultatif)')}
        <input value={name} placeholder={info.name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="my-ai-actions">
        <button type="submit" disabled={busy || (access === 'cle' && !key.trim())}>
          {t('Ajouter')}
        </button>
        <button type="button" className="button-secondary" onClick={onCancel}>
          {t('Annuler')}
        </button>
      </div>
    </form>
  );
}
