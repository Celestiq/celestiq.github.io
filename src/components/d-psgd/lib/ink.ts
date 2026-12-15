/** Bench tokens read from CSS, so canvas drawings follow the theme. Redraw on the `themechange` event. */
import { useEffect, useRef } from 'preact/hooks';

const NAMES = ['mat', 'mat-2', 'mat-ink', 'paper', 'paper-2', 'ink', 'ink-soft', 'pencil', 'tape', 'tool', 'tool-text', 'ok',
  'metal', 'metal-2', 'metal-3', 'board', 'wire-a', 'wire-b', 'wire-c', 'shadow', 'rule', 'lit', 'lit-2', 'lit-ink', 'lit-soft', 'head', 'body', 'hand'] as const;
export type Ink = Record<(typeof NAMES)[number], string>;

export function ink(): Ink {
  const s = getComputedStyle(document.documentElement);
  const o = {} as Ink;
  for (const n of NAMES) o[n] = s.getPropertyValue(`--${n}`).trim();
  return o;
}

/** '#rrggbb' to [r, g, b]. */
export function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Calls `redraw` when the lamp switches the theme. */
export function useThemeChange(redraw: () => void) {
  const cb = useRef(redraw);
  cb.current = redraw;
  useEffect(() => {
    const f = () => cb.current();
    addEventListener('themechange', f);
    return () => removeEventListener('themechange', f);
  }, []);
}
