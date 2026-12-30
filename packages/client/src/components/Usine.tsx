import { useEffect, useRef } from 'react';
import { type FactoryBand, openBand } from '../lib/music';
import { startFactory } from '../lib/usine';

/** The logo as a factory of projects, at the bottom of the welcome screen (ADR-0093, ADR-0094). */
export function Usine({ sound }: { sound: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const band = useRef<FactoryBand>(undefined);
  useEffect(() => (canvas.current ? startFactory(canvas.current, band) : undefined), []);
  useEffect(() => {
    if (!sound) return;
    const opened = openBand();
    band.current = opened;
    return () => {
      band.current = undefined;
      opened.close();
    };
  }, [sound]);
  return <canvas ref={canvas} className="usine" data-testid="usine" aria-hidden="true" />;
}
