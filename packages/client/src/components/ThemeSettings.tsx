import { useState } from 'react';
import { t } from '../lib/i18n';
import { readThemeChoice, setThemeChoice, THEMES, type ThemeChoice } from '../lib/theme';
import { LanguageSwitch } from './LanguageSwitch';

/** Réglages > Apparence (ADR-0054, ADR-0084): the theme and the language, kept by the browser. */
export function ThemeSettings() {
  const [choice, setChoice] = useState<ThemeChoice>(readThemeChoice);
  return (
    <div className="settings-section" data-testid="theme-settings">
      <LanguageSwitch />
      <p className="hint">
        {t(
          'La langue de l’interface, retenue par ce navigateur. Les agents, eux, vous répondent dans la langue où vous leur écrivez.',
        )}
      </p>
      <div className="segmented" role="radiogroup" aria-label={t('Thème')}>
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            role="radio"
            aria-checked={choice === theme.id}
            className={choice === theme.id ? 'active' : ''}
            onClick={() => {
              setChoice(theme.id);
              setThemeChoice(theme.id);
            }}
          >
            {theme.label}
          </button>
        ))}
      </div>
      <p className="hint">
        {t(
          '« Système » suit le réglage clair ou sombre de cet appareil. Le choix est retenu par ce navigateur : le téléphone et le PC peuvent avoir chacun le leur. Le terminal et l’éditeur suivent le thème.',
        )}
      </p>
    </div>
  );
}
