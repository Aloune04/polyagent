import { setVolume, useMusic } from '../lib/music';
import { t } from '../lib/i18n';

/** The slider of the music: the same volume for the agents at work and a project played again. */
export function MusicVolume() {
  const { volume } = useMusic();
  return (
    <label className="music-volume">
      <span>{t('Volume')}</span>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={volume}
        aria-valuetext={t('{n} %', { n: volume })}
        onChange={(e) => setVolume(Number(e.target.value))}
      />
      <span className="music-volume-value" aria-hidden="true">
        {t('{n} %', { n: volume })}
      </span>
    </label>
  );
}
