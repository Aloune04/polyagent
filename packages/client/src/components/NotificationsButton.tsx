import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

/** Whether this browser can receive Polyagent's notifications (ADR-0053). */
function supported(): boolean {
  return (
    import.meta.env.PROD &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** The VAPID public key (base64url) as the browser wants it. */
function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/**
 * Subscribes this device to « <agent> vous attend » (ADR-0053), or unsubscribes it. Shown only
 * where notifications can work: the installed application over HTTPS, or this PC.
 */
export function NotificationsButton({ icon }: { icon: React.ReactNode }) {
  const [on, setOn] = useState<boolean>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supported()) return;
    let alive = true;
    navigator.serviceWorker.ready
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => alive && setOn(Boolean(sub) && Notification.permission === 'granted'))
      .catch(() => alive && setOn(false));
    return () => {
      alive = false;
    };
  }, []);

  if (!supported() || on === undefined) return null;

  const toggle = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const current = await reg.pushManager.getSubscription();
      if (on && current) {
        await api.unsubscribeNotifications(current.endpoint);
        await current.unsubscribe();
        setOn(false);
        return;
      }
      if ((await Notification.requestPermission()) !== 'granted') {
        alert(t('Les notifications sont bloquées pour Polyagent dans les réglages du navigateur.'));
        return;
      }
      const { publicKey } = await api.notifications();
      const sub =
        current ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        }));
      await api.subscribeNotifications(sub.toJSON());
      setOn(true);
    } catch (err) {
      alert(
        t('Notifications : {error}', { error: err instanceof Error ? err.message : String(err) }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      className={`button-secondary icon-only${on ? ' active' : ''}`}
      data-testid="notifications-button"
      aria-pressed={on}
      aria-label={on ? t('Couper les notifications') : t('Recevoir les notifications')}
      title={
        on
          ? t(
              'Notifications activées sur cet appareil : « <agent> vous attend ». Cliquer pour les couper.',
            )
          : t('Recevoir une notification sur cet appareil quand un agent vous attend')
      }
      disabled={busy}
      onClick={() => void toggle()}
    >
      {icon}
    </button>
  );
}
