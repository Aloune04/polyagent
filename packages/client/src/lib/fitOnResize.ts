import { useEffect, type RefObject } from 'react';
import type { ReactFlowInstance } from '@xyflow/react';

/**
 * Fits the graph again when its box changes size: the panel appears, the page lays out the
 * agents, the preview is shown or hidden. A graph fitted while its box was still empty would
 * otherwise stay out of sight.
 */
export function useFitOnResize(
  ref: RefObject<HTMLElement | null>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  flow: ReactFlowInstance<any, any> | undefined,
) {
  useEffect(() => {
    const box = ref.current;
    if (!box || !flow) return;
    let last = '';
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const size = `${Math.round(width)}x${Math.round(height)}`;
      if (size === last || width === 0 || height === 0) return;
      last = size;
      clearTimeout(timer);
      timer = setTimeout(() => void flow.fitView({ padding: 0.15, maxZoom: 1 }), 100);
    });
    observer.observe(box);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [ref, flow]);
}
