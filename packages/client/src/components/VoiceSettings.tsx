import { useState } from 'react';
import type { ListenEngineId, SettingsResponse, VoiceEngineId } from '@multi-ide/shared';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { detectVoice, testVoice } from '../lib/speech';

interface Props {
  settings: SettingsResponse;
  onChange: (settings: SettingsResponse) => void;
}

const ENGINES: { id: VoiceEngineId; name: string; about: string }[] = [
  {
    id: 'navigateur',
    name: t('Voix du navigateur'),
    about: t(
      'Gratuite, rien à installer. La qualité dépend de ton navigateur et de ton système. Rien ne quitte ta machine, sauf avec certains navigateurs qui envoient le texte à leur service.',
    ),
  },
  {
    id: 'piper',
    name: t('Piper, dans la pile Docker'),
    about: t(
      'Voix française locale, gratuite et hors ligne : les phrases restent chez toi. Demande le service « voix » de docker-compose.yml (docs/installation-docker.md).',
    ),
  },
  {
    id: 'openai',
    name: t('OpenAI, avec ta clé d’API'),
    about: t(
      'Voix d’OpenAI, payante au volume. Les phrases dites (noms d’agents, questions) partent chez OpenAI. Il faut une clé de ton compte API : ce n’est pas l’abonnement ChatGPT, les deux se facturent à part.',
    ),
  },
];

const LISTENERS: { id: ListenEngineId; name: string; about: string }[] = [
  {
    id: 'navigateur',
    name: t('Reconnaissance du navigateur'),
    about: t(
      'Gratuite, les mots s’affichent pendant que tu parles. Chrome et Edge seulement, et elle écorche souvent les noms d’agents et les mots techniques. Chrome envoie le son à Google.',
    ),
  },
  {
    id: 'local',
    name: t('Whisper, dans la pile Docker'),
    about: t(
      'Whisper sur ta machine, gratuit : ta voix ne sort pas de chez toi. Le modèle (environ 500 Mo) se télécharge à la première phrase, qui prend donc un moment. Demande le service « voix » de docker-compose.yml.',
    ),
  },
  {
    id: 'openai',
    name: t('Whisper d’OpenAI, avec ta clé d’API'),
    about: t(
      'Le plus juste sur les noms et les mots techniques, et dans tous les navigateurs. Payant au volume (de l’ordre d’un centime la minute parlée) ; le son de tes phrases part chez OpenAI.',
    ),
  },
];

/**
 * Who reads aloud (ADR 0039): the browser, the stack's Piper, or OpenAI with the person's own
 * key; and who listens (ADR-0070): the browser, or Whisper. The key stays on the server and is
 * never sent back.
 */
export function VoiceSettings({ settings, onChange }: Props) {
  const { voice } = settings;
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [test, setTest] = useState<string>();

  const save = async (body: Parameters<typeof api.setVoice>[0]) => {
    setBusy(true);
    setError(undefined);
    setTest(undefined);
    try {
      onChange(await api.setVoice(body));
      setKey('');
      await detectVoice();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const tryVoice = async () => {
    setBusy(true);
    setTest(undefined);
    await detectVoice();
    // i18n-ignore : read by a French voice (lib/speech.ts)
    const problem = await testVoice('Bonjour, voici la voix choisie pour les annonces.');
    setTest(problem ?? t('Lue.'));
    setBusy(false);
  };

  return (
    <div className="form settings-section" data-testid="voice-settings">
      <fieldset className="voice-engines">
        <legend>{t('Qui lit à voix haute')}</legend>
        {ENGINES.map((e) => {
          const state = voice.engines.find((x) => x.id === e.id);
          return (
            <label key={e.id} className="voice-engine">
              <input
                type="radio"
                name="voice-engine"
                data-testid={`voice-engine-${e.id}`}
                checked={voice.engine === e.id}
                disabled={busy || !state?.ready}
                onChange={() => void save({ engine: e.id })}
              />
              <span>
                <strong>{e.name}</strong>
                {!state?.ready && state?.note && <em> · {state.note}</em>}
                <span className="hint">{e.about}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <label
        className="toggle voice-director"
        title={t(
          'Par défaut, tout ce que vous dites (ou écrivez dans le panneau vocal) va au directeur, qui comprend les phrases libres et vous répond à voix haute. Décochée, ou sans directeur lancé : seules les commandes rapides (« où en est l’agent 1 ? », « fusionne… ») sont comprises. Commencer par « commande » passe toujours par elles.',
        )}
      >
        <input
          type="checkbox"
          data-testid="voice-director"
          checked={voice.director}
          disabled={busy}
          onChange={() => void save({ director: !voice.director })}
        />
        {t('Ce que je dis va au directeur')}
        <span className="info-mark" aria-hidden="true">
          ⓘ
        </span>
      </label>

      <fieldset className="voice-engines" data-testid="listen-engines">
        <legend>{t('Qui écoute ta voix')}</legend>
        {LISTENERS.map((e) => {
          const state = voice.listen.engines.find((x) => x.id === e.id);
          return (
            <label key={e.id} className="voice-engine">
              <input
                type="radio"
                name="listen-engine"
                data-testid={`listen-engine-${e.id}`}
                checked={voice.listen.engine === e.id}
                disabled={busy || !state?.ready}
                onChange={() => void save({ listen: e.id })}
              />
              <span>
                <strong>{e.name}</strong>
                {!state?.ready && state?.note && <em> · {state.note}</em>}
                <span className="hint">{e.about}</span>
              </span>
            </label>
          );
        })}
        <p className="hint">
          {t(
            'Avec Whisper, « Dis Polyagent » reste entendu par le navigateur : Whisper n’écoute pas en permanence, il transcrit chaque phrase dite après un appui sur le micro ou la barre d’espace.',
          )}
        </p>
      </fieldset>

      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void save({ openaiKey: key });
        }}
      >
        <p className="settings-current" data-testid="openai-status">
          {voice.openai.key
            ? rich('Clé OpenAI enregistrée {hint}.', { hint: <code>{voice.openai.hint}</code> })
            : t('Aucune clé OpenAI enregistrée.')}
        </p>
        <label>
          {voice.openai.key ? t('Remplacer la clé') : t('Clé d’API OpenAI')}
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            data-testid="openai-key"
          />
        </label>
        <label>
          {t('Voix d’OpenAI')}
          <select
            value={voice.openai.voice}
            disabled={busy}
            onChange={(e) => void save({ openaiVoice: e.target.value })}
          >
            {voice.openai.voices.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className="form-actions">
          {voice.openai.key && (
            <button
              type="button"
              className="button-secondary"
              disabled={busy}
              onClick={() =>
                confirm(t('Supprimer la clé OpenAI enregistrée ?')) && void save({ openaiKey: '' })
              }
            >
              {t('Supprimer la clé')}
            </button>
          )}
          <button type="submit" className="button" disabled={!key.trim() || busy}>
            {t('Enregistrer la clé')}
          </button>
        </div>
      </form>

      {error && <p className="form-error">{error}</p>}
      <div className="form-actions">
        <button
          type="button"
          className="button-secondary"
          data-testid="voice-test"
          disabled={busy}
          onClick={() => void tryVoice()}
        >
          {t('Essayer la voix')}
        </button>
        {test && (
          <span className={test === t('Lue.') ? 'hint' : 'form-error'} role="status">
            {test}
          </span>
        )}
      </div>

      <div className="settings-help">
        <h3>{t('Et la voix de Claude ou de ChatGPT ?')}</h3>
        <p>
          {rich(
            'Le mode vocal de Claude et celui de ChatGPT n’existent que dans leurs applications : ils ne peuvent pas servir à Polyagent. La commande {cmd} de Claude Code est une dictée du terminal, sans lien avec les annonces. Seule la voix de l’API d’OpenAI est utilisable ici, avec une clé à toi (d’autres fournisseurs peuvent s’ajouter de la même façon). Source des constats : recherche faite le 11 novembre 2026, non vérifiée auprès des éditeurs.',
            { cmd: <code>/voice</code> },
          )}
        </p>
      </div>
    </div>
  );
}
