import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'multi-ide:hover-zoom';
const OPEN_DELAY_MS = 3000;
const CLOSE_DELAY_MS = 200;
/** The keyboard follows the mouse sooner than the zoom; it waits a little for a text being typed. */
const REST_DELAY_MS = 500;
const REST_TRIES = 8;
/** How much bigger the zoomed terminal is than its slot, within the main area. */
const SCALE = 1.7;

// ---- On/off setting, shared by every pane and remembered in this browser ----

const listeners = new Set<() => void>();
let enabled = readSetting();

function readSetting(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHoverZoomEnabled(value: boolean): void {
  enabled = value;
  try {
    localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
  } catch {
    // storage unavailable: the setting just won't persist
  }
  listeners.forEach((l) => l());
}

export function useHoverZoomEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => enabled,
  );
}

// ---- Per-pane behaviour ----

export interface ZoomRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Enlarges a pane over its neighbours while the mouse rests on it. The pane is really
 * resized (not CSS-scaled) so the terminal stays sharp and clickable. `onRest` tells that the
 * mouse has rested there, whether the zoom is on or not; it is asked again while it says false.
 */
export function useHoverZoom(slotRef: React.RefObject<HTMLElement | null>, onRest: () => boolean) {
  const on = useHoverZoomEnabled();
  const [rect, setRect] = useState<ZoomRect>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const restTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const openLater = useRef(() => {});
  const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const open = useCallback(() => {
    const slot = slotRef.current;
    const main = slot?.closest('.main')?.getBoundingClientRect();
    if (!slot || !main) return;
    // A text being selected would move under the mouse.
    if (slot.matches(':active')) {
      timer.current = setTimeout(() => openLater.current(), REST_DELAY_MS);
      return;
    }
    const area = inset(main, 8);
    const s = slot.getBoundingClientRect();
    const width = Math.min(area.width, Math.max(s.width * SCALE, 640));
    const height = Math.min(area.height, Math.max(s.height * SCALE, 420));
    // Centre on the slot, then keep it inside the main area.
    const left = clamp(s.left + s.width / 2 - width / 2, area.left, area.right - width);
    const top = clamp(s.top + s.height / 2 - height / 2, area.top, area.bottom - height);
    if (width <= s.width + 8 && height <= s.height + 8) return; // already big enough
    setRect({ top, left, width, height });
  }, [slotRef]);
  useEffect(() => {
    openLater.current = open;
  }, [open]);

  const onMouseEnter = useCallback(() => {
    clearTimeout(timer.current);
    if (!canHover()) return;
    timer.current = setTimeout(() => on && open(), rect ? 0 : OPEN_DELAY_MS);
    clearTimeout(restTimer.current);
    const rest = (tries: number) => {
      restTimer.current = setTimeout(() => {
        if (!onRest() && tries > 1) rest(tries - 1);
      }, REST_DELAY_MS);
    };
    rest(REST_TRIES);
  }, [on, open, rect, onRest]);

  const onMouseLeave = useCallback(() => {
    clearTimeout(timer.current);
    clearTimeout(restTimer.current);
    timer.current = setTimeout(() => setRect(undefined), CLOSE_DELAY_MS);
  }, []);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(restTimer.current);
    },
    [],
  );

  return { zoomRect: on ? rect : undefined, onMouseEnter, onMouseLeave };
}

/**
 * For something that grows in place (a step of the plan): true once the mouse has rested on it
 * for as long as the terminals ask, false a moment after it leaves. Follows the same on/off
 * setting as the terminals; never on a touch screen.
 */
export function useDwell() {
  const on = useHoverZoomEnabled();
  const [zoomed, setZoomed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const onMouseEnter = useCallback(() => {
    clearTimeout(timer.current);
    if (!on || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    timer.current = setTimeout(() => setZoomed(true), zoomed ? 0 : OPEN_DELAY_MS);
  }, [on, zoomed]);

  const onMouseLeave = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setZoomed(false), CLOSE_DELAY_MS);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return { zoomed: on && zoomed, onMouseEnter, onMouseLeave };
}

function inset(r: DOMRect, by: number) {
  return {
    left: r.left + by,
    top: r.top + by,
    right: r.right - by,
    bottom: r.bottom - by,
    width: r.width - by * 2,
    height: r.height - by * 2,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}
