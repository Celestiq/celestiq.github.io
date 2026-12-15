/** The hero's picture and the screens' wiring. A cat face reads best at 16x16 under noise (tested against a smile,
 *  a house and a sailboat): the ears make it unmistakable even on a 22px screen. */
import type { Adj } from './topology';

export const S = 16;
export const G = 10;

const CAT = `
................
.#............#.
.##..........##.
.###........###.
.####......####.
.##############.
.##############.
.###..####..###.
.###..####..###.
.##############.
.######..######.
.##############.
..####.##.####..
...##########...
.....######.....
................`;

export const picture = Float64Array.from(CAT.trim().split('\n').flatMap((l) => [...l].map((c) => (c === '#' ? 1 : 0))));

/** Each screen is cabled to the screens beside it, above and below it on the 10x10 bench. */
export function gridAdj(g = G): { A: Adj; edges: [number, number][] } {
  const n = g * g, A = new Uint8Array(n * n), edges: [number, number][] = [];
  for (let r = 0; r < g; r++) for (let c = 0; c < g; c++) {
    const i = r * g + c;
    if (c < g - 1) { A[i * n + i + 1] = 1; A[(i + 1) * n + i] = 1; edges.push([i, i + 1]); }
    if (r < g - 1) { A[i * n + i + g] = 1; A[(i + g) * n + i] = 1; edges.push([i, i + g]); }
  }
  return { A, edges };
}
