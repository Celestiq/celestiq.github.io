/** Moves an envelope along a route on a scene, drawing the trail behind it. Shared by the hero, the guide and the unplug scene. */
import { Track, SPEED, pathD, type Pt } from './geo';

export interface Flight { cancelled: boolean }
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Fly `env` along `pts`. `hide` is a [from, to] range of distance in which the envelope is out of sight
 * (inside a building), and `pause` how long it stays there. `cut` stops the flight at that fraction (a dropped packet).
 */
export function fly(svg: SVGSVGElement, env: SVGGElement, trail: SVGPathElement | null, pts: Pt[],
  o: { hide?: [number, number]; pause?: number; speed?: number; cut?: number; flight?: Flight; keepTrail?: boolean } = {}): Promise<void> {
  const tr = new Track(pts);
  const L = tr.length * (o.cut ?? 1);
  const speed = o.speed ?? SPEED;
  const pause = o.pause ?? 0;
  if (trail) {
    trail.setAttribute('d', pathD(pts));
    const tl = trail.getTotalLength();
    trail.style.strokeDasharray = `${tl} ${tl}`;
    trail.style.strokeDashoffset = `${tl}`;
    trail.style.opacity = '1';
    trail.style.transition = 'none';
  }
  const place = (d: number) => {
    const [x, y] = tr.at(d / tr.length);
    env.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    const inside = o.hide && d > o.hide[0] && d < o.hide[1];
    env.style.opacity = inside ? '0' : '1';
    if (trail) { const tl = trail.getTotalLength(); trail.style.strokeDashoffset = `${tl * (1 - d / tr.length)}`; }
  };
  if (reduced()) { place(L); return Promise.resolve(); }
  const hideAt = o.hide?.[0] ?? Infinity;
  const tHide = (Math.min(hideAt, L) / speed) * 1000;
  const total = (L / speed) * 1000 + (hideAt < L ? pause : 0);
  return new Promise((res) => {
    let prev = performance.now(), el = 0;
    const tick = (now: number) => {
      if (o.flight?.cancelled) return res();
      const dt = Math.min(64, now - prev); prev = now;
      if (svg.dataset.paused === '1') { svg.addEventListener('plresume', () => { prev = performance.now(); requestAnimationFrame(tick); }, { once: true }); return; }
      el += dt;
      const t = Math.min(total, el);
      const d = t < tHide ? (t / 1000) * speed : t < tHide + pause ? hideAt + 0.01 : Math.min(L, hideAt + ((t - tHide - pause) / 1000) * speed);
      place(Math.min(d, L));
      if (t < total) requestAnimationFrame(tick); else res();
    };
    requestAnimationFrame(tick);
  });
}

/** Fade a trail out. */
export function fadeTrail(trail: SVGPathElement | null, ms = 500) {
  if (!trail) return;
  trail.style.transition = `opacity ${ms}ms`;
  trail.style.opacity = '0';
}

/** Distance along a route where a sub-route ends: used to hide the envelope inside a building. */
export const lenOf = (pts: Pt[]) => new Track(pts).length;

/** Pause every flight on a scene while it is off screen or the tab is hidden. */
export function watch(svg: SVGSVGElement) {
  let seen = true;
  const set = () => {
    const p = !seen || document.hidden;
    const was = svg.dataset.paused === '1';
    svg.dataset.paused = p ? '1' : '0';
    if (was && !p) svg.dispatchEvent(new Event('plresume'));
  };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; set(); }).observe(svg);
  document.addEventListener('visibilitychange', set);
}
