import { useEffect, useState, type FormEvent } from 'react';
import type { Verification } from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';

/** A check as edited: the command on one line, the duration in minutes. */
interface Row {
  name: string;
  folder: string;
  command: string;
  files: string;
  minutes: string;
  weight: Verification['weight'];
}

const toRow = (v: Verification): Row => ({
  name: v.name,
  folder: v.folder,
  command: v.command.join(' '),
  files: v.files,
  minutes: String(Math.round(v.timeoutSec / 60) || 1),
  weight: v.weight,
});

const fromRow = (r: Row) =>
  ({
    name: r.name,
    folder: r.folder,
    command: r.command.trim().split(/\s+/).filter(Boolean),
    files: r.files,
    timeoutSec: Math.round(Number(r.minutes.replace(',', '.')) * 60),
    weight: r.weight,
  }) as Verification;

const EMPTY: Row = {
  name: '',
  folder: '.',
  command: '',
  files: '',
  minutes: '10',
  weight: 'legere',
};

/**
 * Réglages > Projet: the checks the project declares (ADR-0042), proposed from what it holds and
 * confirmed by the person. Kept by Polyagent, never in the repository: an agent able to change
 * them would have its own commands run.
 */
export function VerificationsSettings() {
  const [rows, setRows] = useState<Row[]>();
  const [saved, setSaved] = useState('');
  const [proposal, setProposal] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);

  useEffect(() => {
    let live = true;
    api
      .verifications()
      .then((r) => {
        if (!live) return;
        const list = r.verifications.map(toRow);
        setRows(list);
        setSaved(JSON.stringify(list));
        setProposal(r.proposal.map(toRow));
      })
      .catch((err: unknown) => live && setError(err instanceof Error ? err.message : String(err)));
    return () => {
      live = false;
    };
  }, []);

  if (!rows) return null;

  const change = (i: number, patch: Partial<Row>) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDone(false);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    setDone(false);
    try {
      const next = (await api.setVerifications(rows.map(fromRow))).map(toRow);
      setRows(next);
      setSaved(JSON.stringify(next));
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const changed = JSON.stringify(rows) !== saved;
  return (
    <form
      className="form settings-section verifications"
      data-testid="verifications-settings"
      onSubmit={save}
    >
      <h3>{t('Vérifications du projet')}</h3>
      <p className="hint">
        {rich(
          'Ce qui vérifie le travail des agents en plus du build du front : tests Java, lint, types… Une vérification légère tourne après chaque modification de ses fichiers, sur une copie figée ; une lourde est laissée à l’intégration continue. La commande ne passe pas par un shell (pas de {and}, de {pipe} ni de {dollar}). Gardé par Polyagent, jamais dans le dépôt : relisez chaque commande, elle tournera sans vous la redemander.',
          { and: <code>&amp;&amp;</code>, pipe: <code>|</code>, dollar: <code>$</code> },
        )}
      </p>
      {rows.length === 0 && proposal.length > 0 && (
        <p className="hint">
          {t(
            proposal.length > 1
              ? '{n} proposées d’après le projet : {commands}.'
              : '{n} proposée d’après le projet : {commands}.',
            { n: proposal.length, commands: proposal.map((p) => p.command).join(', ') },
          )}{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setRows(proposal);
              setDone(false);
            }}
          >
            {t('Reprendre les propositions')}
          </button>
        </p>
      )}
      {rows.map((row, i) => (
        <fieldset key={i} className="verification" data-testid="verification">
          <label>
            {t('Nom')}
            <input
              value={row.name}
              maxLength={60}
              onChange={(e) => change(i, { name: e.target.value })}
            />
          </label>
          <label>
            {t('Commande')}
            <input
              value={row.command}
              spellCheck={false}
              placeholder="mvn -B test"
              onChange={(e) => change(i, { command: e.target.value })}
            />
          </label>
          <label>
            {t('Dossier')}
            <input
              value={row.folder}
              spellCheck={false}
              onChange={(e) => change(i, { folder: e.target.value })}
            />
          </label>
          <label>
            {t('Fichiers concernés')}
            <input
              value={row.files}
              spellCheck={false}
              placeholder="backend/**"
              onChange={(e) => change(i, { files: e.target.value })}
            />
          </label>
          <label>
            {t('Durée max (min)')}
            <input
              value={row.minutes}
              inputMode="numeric"
              onChange={(e) => change(i, { minutes: e.target.value })}
            />
          </label>
          <label>
            {t('Poids')}
            <select
              value={row.weight}
              onChange={(e) => change(i, { weight: e.target.value as Row['weight'] })}
            >
              <option value="legere">{t('Légère : sur ce PC')}</option>
              <option value="lourde">{t('Lourde : intégration continue')}</option>
            </select>
          </label>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setRows(rows.filter((_, j) => j !== i));
              setDone(false);
            }}
          >
            {t('Retirer')}
          </button>
        </fieldset>
      ))}
      {error && <p className="form-error">{error}</p>}
      {done && (
        <p className="hint" role="status">
          {t('Enregistré.')}
        </p>
      )}
      <div className="form-actions">
        <button
          type="button"
          className="button-secondary"
          onClick={() => {
            setRows([...rows, { ...EMPTY }]);
            setDone(false);
          }}
        >
          {t('Ajouter une vérification')}
        </button>
        <button type="submit" className="button-secondary" disabled={busy || !changed}>
          {t('Enregistrer')}
        </button>
      </div>
    </form>
  );
}
