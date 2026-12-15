/**
 * The two-home scene, in one coordinate system (viewBox 0 0 400 460), shared by the hero, the guided demo,
 * the full controls and the unplug scene. Paths are polylines with rounded corners; pathD() draws them and
 * Track walks them, so a moving envelope sits on the drawn line.
 */
export type Pt = [number, number];
export const VIEW = { w: 400, h: 460 };

export const DEV = { A: [62, 379] as Pt, B: [338, 379] as Pt };
export const DOOR = { A: { x: 106, w: 36, y: 340, h: 85, hinge: 106 }, B: { x: 258, w: 36, y: 340, h: 85, hinge: 294 } };
export const SERVER = { x: 172, y: 26, w: 56, h: 72 };
export const RELAY = { x: 180, y: 172, w: 40, h: 40 };

const UP = 356; // the height at which messages leave through the door to climb
const LOW = 392; // the height of the direct line

export const ROUTES = {
  /** device A up to the server, and the server down to device B */
  upA: [DEV.A, [124, UP], [178, UP], [178, 126], [192, 98]] as Pt[],
  upB: [DEV.B, [276, UP], [222, UP], [222, 126], [208, 98]] as Pt[],
  inServer: [[192, 98], [200, 70], [208, 98]] as Pt[],
  /** device to the relay */
  relA: [DEV.A, [124, UP], [178, UP], [178, 232], [192, 212]] as Pt[],
  relB: [DEV.B, [276, UP], [222, UP], [222, 232], [208, 212]] as Pt[],
  inRelay: [[192, 212], [200, 196], [208, 212]] as Pt[],
  direct: [DEV.A, [124, LOW], [276, LOW], DEV.B] as Pt[],
};

export const join = (...parts: Pt[][]) => parts.reduce<Pt[]>((a, p) => (a.length ? [...a, ...p.slice(1)] : [...p]), []);
export const rev = (p: Pt[]) => [...p].reverse();
export const CLOUD_AB = join(ROUTES.upA, ROUTES.inServer, rev(ROUTES.upB));
export const RELAY_AB = join(ROUTES.relA, ROUTES.inRelay, rev(ROUTES.relB));

type Seg = { kind: 'L'; to: Pt } | { kind: 'Q'; c: Pt; to: Pt };
function segs(p: Pt[], r: number): { start: Pt; s: Seg[] } {
  const s: Seg[] = [];
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const d = Math.min(r, l1 / 2, l2 / 2);
    const p1: Pt = [b[0] - ((b[0] - a[0]) / l1) * d, b[1] - ((b[1] - a[1]) / l1) * d];
    const p2: Pt = [b[0] + ((c[0] - b[0]) / l2) * d, b[1] + ((c[1] - b[1]) / l2) * d];
    s.push({ kind: 'L', to: p1 }, { kind: 'Q', c: b, to: p2 });
  }
  s.push({ kind: 'L', to: p[p.length - 1] });
  return { start: p[0], s };
}
const f = (n: number) => Math.round(n * 10) / 10;
export function pathD(p: Pt[], r = 14) {
  const { start, s } = segs(p, r);
  return `M${f(start[0])} ${f(start[1])}` + s.map((x) => (x.kind === 'L' ? `L${f(x.to[0])} ${f(x.to[1])}` : `Q${f(x.c[0])} ${f(x.c[1])} ${f(x.to[0])} ${f(x.to[1])}`)).join('');
}

/** A walkable version of a rounded path. */
export class Track {
  pts: Pt[] = []; acc: number[] = [0]; length = 0;
  constructor(p: Pt[], r = 14) {
    const { start, s } = segs(p, r);
    let cur = start;
    this.pts.push(cur);
    for (const x of s) {
      if (x.kind === 'L') this.add(x.to);
      else for (let k = 1; k <= 8; k++) {
        const t = k / 8, u = 1 - t;
        this.add([u * u * cur[0] + 2 * u * t * x.c[0] + t * t * x.to[0], u * u * cur[1] + 2 * u * t * x.c[1] + t * t * x.to[1]]);
      }
      cur = x.to;
    }
  }
  private add(q: Pt) {
    const l = this.pts[this.pts.length - 1];
    this.length += Math.hypot(q[0] - l[0], q[1] - l[1]);
    this.pts.push(q); this.acc.push(this.length);
  }
  /** The point at a fraction 0..1 of the length. */
  at(frac: number): Pt {
    const d = Math.max(0, Math.min(1, frac)) * this.length;
    let i = 1;
    while (i < this.acc.length - 1 && this.acc[i] < d) i++;
    const s = this.acc[i] - this.acc[i - 1] || 1, t = (d - this.acc[i - 1]) / s;
    const [a, b] = [this.pts[i - 1], this.pts[i]];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
}

/** Speed of a message on the drawing, in units per second. The same on every route, so a longer route takes longer. */
export const SPEED = 300;
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Run fn(progress 0..1) over ms, on animation frames. Resolves at the end. Reduced motion: one frame at the end. */
export function tween(ms: number, fn: (t: number) => void, signal?: { cancelled: boolean }): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || ms <= 0) { fn(1); return Promise.resolve(); }
  return new Promise((res) => {
    const t0 = performance.now();
    const tick = (now: number) => {
      if (signal?.cancelled) return res();
      const t = Math.min(1, (now - t0) / ms);
      fn(t);
      if (t < 1) requestAnimationFrame(tick); else res();
    };
    requestAnimationFrame(tick);
  });
}
/** A pause. With reduced motion it stays long enough to read a caption. */
export const wait = (ms: number) =>
  new Promise<void>((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.min(ms, 700) : ms));
