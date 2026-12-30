import { language, LANGUAGES, setLanguage, t } from '../lib/i18n';

/**
 * The language of the interface (ADR-0084): in Réglages > Apparence, on the welcome screen and at
 * the first step of the guided setup, so that it is chosen from the first opening.
 */
export function LanguageSwitch() {
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={t('Langue')}
      data-testid="language-switch"
    >
      {LANGUAGES.map((l) => (
        <button
          key={l.id}
          type="button"
          role="radio"
          lang={l.id}
          aria-checked={language === l.id}
          className={language === l.id ? 'active' : ''}
          onClick={() => setLanguage(l.id)}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
