import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@xterm/xterm/css/xterm.css';
import './styles.css';
import { App } from './App';
import { language } from './lib/i18n';
import { startIconTips } from './lib/iconTips';
import { startThemes } from './lib/theme';
import { unlockAudioOnFirstTouch } from './lib/speech';

document.documentElement.lang = language;
// The theme chosen on this device, before the first paint (ADR-0054).
startThemes();
// A phone plays the voice only after a touch on the page: the first one unlocks it.
unlockAudioOnFirstTouch();
startIconTips();

// Docker et local utilisent la même adresse : un fond différent dit lequel est ouvert.
fetch('/api/environnement')
  .then((r) => r.json())
  .then((r: { environnement?: string }) => {
    if (r.environnement) document.documentElement.dataset.environnement = r.environnement;
  })
  .catch(() => {});

// Installable application (ADR-0053): only with the compiled page, and only where the browser
// allows it (HTTPS, or this PC itself). On the Wi-Fi in http, the page stays a page.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
