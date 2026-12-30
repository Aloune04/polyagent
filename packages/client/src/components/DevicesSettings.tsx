import { useCallback, useEffect, useRef, useState } from 'react';
import type { DevicesResponse, PairingResponse } from '@multi-ide/shared';
import { api } from '../lib/api';
import { locale, rich, t } from '../lib/i18n';

/** Day and time, in French: « 15/10, 21:04 ». */
function when(at: number): string {
  return new Date(at).toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * The phones and other computers allowed to use Polyagent over the home Wi-Fi (ADR-0034): a
 * QR code to pair one, and the paired ones, each removable at once. Shown on the PC only.
 */
export function DevicesSettings() {
  const [state, setState] = useState<DevicesResponse>();
  const [pairing, setPairing] = useState<PairingResponse>();
  const [error, setError] = useState<string>();
  const [now, setNow] = useState(() => Date.now());
  const [published, setPublished] = useState<string>();

  /** Devices paired when the QR code was shown: one more means the code is used up. */
  const before = useRef<number>(undefined);

  const load = useCallback(() => {
    api.devices().then(
      (next) => {
        setState(next);
        if (before.current !== undefined && next.devices.length > before.current) {
          before.current = undefined;
          setPairing(undefined);
        }
      },
      (err: Error) => setError(err.message),
    );
  }, []);
  useEffect(() => {
    load();
    // A phone that pairs shows up in the list, and the code counts down.
    const timer = setInterval(() => {
      setNow(Date.now());
      load();
    }, 3000);
    return () => clearInterval(timer);
  }, [load]);

  const count = state?.devices.length ?? 0;

  const pair = async () => {
    setError(undefined);
    try {
      before.current = count;
      setPairing(await api.startPairing());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const remove = async (id: string) => {
    setError(undefined);
    try {
      await api.removeDevice(id);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const publish = async () => {
    setError(undefined);
    setPublished(undefined);
    try {
      setPublished((await api.publishTailscale()).url);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  if (!state) {
    return error ? (
      <p className="form-error">{error}</p>
    ) : (
      <p className="hint">{t('Chargement…')}</p>
    );
  }
  const { tailscale } = state;
  const left = pairing ? Math.max(0, Math.round((pairing.expiresAt - now) / 1000)) : 0;

  return (
    <div className="settings-section devices" data-testid="devices-settings">
      <div className="tailscale" data-testid="tailscale">
        <h3>{t('De partout, en HTTPS (Tailscale)')}</h3>
        {!tailscale.installed ? (
          <p className="hint">
            {t(
              'Pour joindre Polyagent de partout et installer l’application sur le téléphone, installez Tailscale (gratuit, tailscale.com/download) sur ce PC et sur le téléphone, avec le même compte. Polyagent n’est jamais ouvert à Internet : seulement à vos appareils.',
            )}
          </p>
        ) : !tailscale.running ? (
          <p className="hint">
            {t('Tailscale est installé mais pas connecté sur ce PC : ouvrez-le et connectez-vous.')}
          </p>
        ) : (
          <>
            <p className="hint">
              {rich(
                'Ce PC est {name} dans votre réseau Tailscale. Publiez-y Polyagent (commande {cmd}), puis ajoutez le téléphone ci-dessous.',
                { name: <code>{tailscale.name}</code>, cmd: <code>{tailscale.command}</code> },
              )}
            </p>
            {tailscale.servesUs === false && (
              <p className="form-error" data-testid="tailscale-wrong-target">
                {rich(
                  'L’adresse {url} mène aujourd’hui à {served}, pas à ce Polyagent : le téléphone reçoit une erreur. Cliquez sur « Publier Polyagent dans Tailscale » pour la corriger.',
                  {
                    url: <code>https://{tailscale.name}</code>,
                    served: <code>{tailscale.served}</code>,
                  },
                )}
              </p>
            )}
            {tailscale.servesUs === undefined && !published && (
              <p className="hint" data-testid="tailscale-not-served">
                {t(
                  'Rien n’est encore publié dans Tailscale : cliquez sur le bouton avant d’appairer le téléphone.',
                )}
              </p>
            )}
            <button type="button" className="button-secondary" onClick={() => void publish()}>
              {t('Publier Polyagent dans Tailscale')}
            </button>
            {published && (
              <p className="hint" role="status">
                {rich(
                  'Publié : {url}. Ouvrez cette adresse sur le téléphone une fois appairé, puis « Ajouter à l’écran d’accueil ».',
                  { url: <code>{published}</code> },
                )}
              </p>
            )}
          </>
        )}
      </div>
      {state.addresses.length > 0 ? (
        <>
          <p className="hint">
            {rich(
              'Polyagent est joignable à l’adresse {url}. Seuls les appareils appairés ici peuvent l’utiliser.',
              { url: <code>{state.addresses[0]}</code> },
            )}
          </p>
          {pairing && left > 0 ? (
            <div className="pairing" data-testid="pairing">
              <p>
                {t(
                  'Scannez ce code avec l’appareil photo du téléphone (sur le Wi-Fi du PC, ou connecté à Tailscale) :',
                )}
              </p>
              <div
                className="pairing-qr"
                role="img"
                aria-label={t('QR code d’appairage')}
                dangerouslySetInnerHTML={{ __html: pairing.qr }}
              />
              <p className="pairing-short" data-testid="pairing-short">
                {t('Code :')}{' '}
                <strong>
                  {pairing.short.slice(0, 3)} {pairing.short.slice(3)}
                </strong>
              </p>
              <p className="hint">
                {rich(
                  'À taper dans l’app de l’écran d’accueil d’un iPhone, qui ne partage pas l’appairage de Safari. Ou ouvrez {url} sur le téléphone. Valable encore {min} min {sec}, pour un seul appareil.',
                  {
                    url: <code className="pairing-url">{pairing.url}</code>,
                    min: Math.floor(left / 60),
                    sec: String(left % 60).padStart(2, '0'),
                  },
                )}
              </p>
            </div>
          ) : (
            <button type="button" className="button-secondary" onClick={() => void pair()}>
              {t('Ajouter un téléphone')}
            </button>
          )}
        </>
      ) : (
        <p className="hint" data-testid="devices-local">
          {tailscale.running
            ? t(
                'Publiez Polyagent dans Tailscale (ci-dessus) : le bouton « Ajouter un téléphone » et son QR code apparaissent alors ici.',
              )
            : t(
                'Polyagent n’écoute que sur ce PC. Pour le suivre depuis votre téléphone, connectez Tailscale (ci-dessus), ou, chez vous seulement, relancez-le avec « pnpm demarrer --reseau ».',
              )}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      <h3>{t('Appareils appairés')}</h3>
      {count === 0 ? (
        <p className="hint">{t('Aucun pour le moment.')}</p>
      ) : (
        <ul className="devices-list">
          {state.devices.map((d) => (
            <li key={d.id}>
              <span>
                <strong>{d.name}</strong>
                <span className="hint">
                  {' '}
                  {t('appairé le {paired}, vu le {seen}', {
                    paired: when(d.pairedAt),
                    seen: when(d.lastSeen),
                  })}
                </span>
              </span>
              <button type="button" className="button-secondary" onClick={() => void remove(d.id)}>
                {t('Retirer')}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">
        {t(
          'La connexion n’est pas chiffrée sur le Wi-Fi (http) : n’utilisez cette option que sur le réseau de la maison. Sur le téléphone, la commande vocale ne marche pas encore (le navigateur demande une connexion chiffrée).',
        )}
      </p>
    </div>
  );
}
