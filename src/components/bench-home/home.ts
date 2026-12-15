/** Home bench behaviour.
 *  1. Objects animate only while in view (.live).
 *  2. Phone and plain layout: a cable runs down the bench from object to object, drawn by scroll.
 *  3. From 1000px wide with motion allowed: html.cam. A sticky stage holds a world of the six objects. Native scroll
 *     position moves a camera over it: the opening shot, then one plateau per station with eased travel between. */

const ease = (t: number) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// scroll lengths, in stage heights
const P0 = .35, T = .95, P = .6, TAIL = .3;
// where each object lies in the cluster: [column, row], snaking along the bench
const SPOT = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 2], [1, 2]];
const NUDGE = [[.04, .02], [-.02, .12], [.03, -.02], [-.04, .06], [.05, -.04], [-.02, .05]];
const TILT = [-3, 2, -1.5, 2.5, -2, 1.5];
// where the cable meets each object: inside a large opaque part (board, house, tray, paper), as a fraction of its box
const DIM = .42;
const ANCH = [[.26, .76], [.74, .74], [.5, .5], [.5, .5], [.3, .55], [-.04, .5]];

interface Cam { wx: number; wy: number; fx: number; fy: number; s: number; }

export function start() {
  const root = document.documentElement;
  const bench = document.querySelector<HTMLElement>('[data-bench]');
  if (!bench) return;
  const stage = bench.querySelector<HTMLElement>('[data-stage]')!;
  const world = bench.querySelector<HTMLElement>('[data-world]')!;
  const pool = bench.querySelector<HTMLElement>('[data-pool]')!;
  const open = bench.querySelector<HTMLElement>('[data-open]')!;
  const stations = [...bench.querySelectorAll<HTMLElement>('[data-station]')];
  const objs = stations.map((s) => s.querySelector<HTMLElement>('[data-obj]')!);
  const cards = stations.map((s) => s.querySelector<HTMLElement>('[data-card]')!);
  const notes = objs.map((o) => o.querySelector<HTMLElement>('[data-note]')!);
  const lamp = world.querySelector<HTMLElement>('.wlamp')!;
  const wcable = world.querySelector<SVGSVGElement>('.wcable')!;
  const cable = bench.querySelector<SVGSVGElement>('[data-cable]')!;

  // 1. play loops only in view
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('live', e.isIntersecting)));
  document.querySelectorAll('.ob').forEach((o) => io.observe(o));

  const mq = matchMedia('(min-width: 1000px) and (prefers-reduced-motion: no-preference)');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let cam = false, W = 0, H = 0, top0 = 0, total = 0, raf = 0;
  let cams: Cam[] = [];
  let starts: number[] = []; // scroll position (stage heights) where each stop's plateau starts
  let lens: number[] = [];
  let poolR = 0, openR = 0;
  let over: boolean[][] = []; // over[j][i]: at station j, thing i lies under the card
  const dimmers = [...objs, lamp];
  const shown: number[] = dimmers.map(() => 1);

  // 2. the phone cable
  let clen = 0, table: [number, number][] = [];
  const layoutCable = () => {
    const b = bench.getBoundingClientRect();
    const pts = objs.map((o, i) => { const r = o.getBoundingClientRect(); return { x: r.left - b.left + r.width * ANCH[i][0], y: r.top - b.top + r.height * ANCH[i][1] }; });
    const gL = 9, gR = b.width - 9;
    let d = `M${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], g = (i - 1) % 2 ? gR : gL;
      d += ` C ${g} ${p.y} ${g} ${p.y} ${g} ${p.y + 90} L ${g} ${q.y - 90} C ${g} ${q.y} ${g} ${q.y} ${q.x} ${q.y}`;
    }
    const paths = cable.querySelectorAll('path');
    paths.forEach((p) => p.setAttribute('d', d));
    clen = paths[0].getTotalLength();
    table = [];
    for (let l = 0; l <= clen; l += 24) table.push([paths[0].getPointAtLength(l).y, l]);
    table.push([paths[0].getPointAtLength(clen).y, clen]);
    paths.forEach((p) => { p.style.strokeDasharray = `${clen} ${clen + 20}`; });
    drawCable();
  };
  const drawCable = () => {
    if (!clen) return;
    const y = innerHeight * .72 - bench.getBoundingClientRect().top;
    let l = 0;
    if (still.matches) l = clen;
    else for (const [py, pl] of table) { if (py <= y) l = Math.max(l, pl); }
    cable.querySelectorAll('path').forEach((p) => { p.style.strokeDashoffset = String(clen - l); });
  };

  // 3. the camera
  const layout = () => {
    W = stage.clientWidth; H = stage.clientHeight;
    const S = Math.min(W * .44, H * .8 * 1.2), h = S / 1.2;
    const gx = S * 1.14, gy = h * 1.22;
    const centers = SPOT.map(([c, r], i) => ({ x: c * gx + S / 2 + NUDGE[i][0] * S, y: r * gy + h / 2 + NUDGE[i][1] * h }));
    objs.forEach((o, i) => {
      o.style.width = `${S}px`;
      o.style.transform = `translate(${centers[i].x - S / 2}px, ${centers[i].y - h / 2}px) rotate(${TILT[i]}deg)`;
    });
    const L = S * .62;
    lamp.style.width = `${L}px`;
    const lx = gx + S * .62, ly = -L * .78;
    lamp.style.transform = `translate(${lx}px, ${ly}px) rotate(10deg)`;
    // the world cable, under the objects
    const an = centers.map((c, i) => ({ x: c.x - S / 2 + S * ANCH[i][0], y: c.y - h / 2 + h * ANCH[i][1] }));
    let d = `M${an[0].x - S * .9} ${an[0].y + h * .1} C ${an[0].x - S * .5} ${an[0].y + h * .1} ${an[0].x - S * .4} ${an[0].y} ${an[0].x} ${an[0].y}`;
    for (let i = 1; i < 6; i++) {
      const a = an[i - 1], b = an[i];
      if (Math.abs(a.y - b.y) < h * .5) { const m = Math.max(a.y, b.y) + h * .45; d += ` C ${lerp(a.x, b.x, .3)} ${m} ${lerp(a.x, b.x, .7)} ${m} ${b.x} ${b.y}`; }
      else { const o = a.x < gx / 2 + S / 2 ? -S * .85 : S * .85; d += ` C ${a.x + o} ${a.y} ${b.x + o} ${b.y} ${b.x} ${b.y}`; }
    }
    wcable.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));

    // cameras: the opening fits the cluster and lamp into the right part of the stage
    const x0 = -S * .04, x1 = Math.max(gx + S * 1.06, lx + L), y0 = ly + L * .1, y1 = 2 * gy + h * 1.1;
    const rw = W * .54, rh = H * .94, s0 = Math.min(rw / (x1 - x0), rh / (y1 - y0));
    cams = [{ wx: (x0 + x1) / 2, wy: (y0 + y1) / 2, fx: W * .71, fy: H * .5, s: s0 }];
    centers.forEach((c, i) => cams.push({ wx: c.x, wy: c.y, fx: W * (i % 2 ? .73 : .27), fy: H * .5, s: 1 }));
    poolR = Math.max(S * .62, 260); openR = Math.max(rw * .62, 300);
    const D = Math.ceil(Math.hypot(W, H) * 2.4);
    pool.style.width = pool.style.height = `${D}px`;
    pool.style.setProperty('--r', `${poolR}px`);

    // which neighbours lie under the card at each station (s = 1 there)
    const boxes = centers.map((c, i) => { const ix = i === 5 ? S * .5 : S * .04, iy = i === 5 ? h * .5 : h * .04; return [c.x - S / 2 - ix, c.y - h / 2 - iy, c.x + S / 2 + ix, c.y + h / 2 + iy]; });
    boxes.push([lx, ly, lx + L, ly + L]);
    over = centers.map((c, j) => {
      const cw = Math.min(W * .41, 600), ch = cards[j].offsetHeight + 20, cl = (j % 2 ? W - W * .53 - cw : W * .53) - 10, ct = H / 2 - ch / 2;
      const fx = cams[j + 1].fx - c.x, fy = cams[j + 1].fy - c.y;
      return boxes.map(([a, b, c2, d]) => a + fx < cl + cw && c2 + fx > cl && b + fy < ct + ch && d + fy > ct);
    });
    starts = []; lens = [];
    let u = 0;
    for (let k = 0; k <= 6; k++) {
      starts.push(u);
      const plateau = k === 0 ? P0 : k === 6 ? P + TAIL : P;
      lens.push(plateau);
      u += plateau + (k < 6 ? T : 0);
    }
    total = u;
    bench.style.setProperty('--track', `${(total + 1) * H}px`);
    top0 = bench.getBoundingClientRect().top + scrollY - (stage.getBoundingClientRect().top - bench.getBoundingClientRect().top) - parseFloat(getComputedStyle(stage).top);
    update();
  };

  /** Position along the stops: k plus how far toward k+1 (raw and eased). */
  const where = (u: number) => {
    for (let k = 0; k <= 6; k++) {
      const pEnd = starts[k] + lens[k];
      if (u <= pEnd || k === 6) return { k, t: 0 };
      if (u < starts[k + 1]) return { k, t: (u - pEnd) / T };
    }
    return { k: 6, t: 0 };
  };
  const stopY = (k: number) => top0 + (starts[k] + lens[k] * (k === 6 ? .3 : .45)) * H;

  let last = -1;
  const update = () => {
    raf = 0;
    if (!cam) { drawCable(); return; }
    const u = clamp((scrollY - top0) / H, 0, total);
    const { k, t } = where(u);
    const e = ease(t), a = cams[k], b = cams[Math.min(6, k + 1)];
    let s = Math.exp(lerp(Math.log(a.s), Math.log(b.s), e));
    if (k > 0 && t > 0) s *= 1 - .2 * Math.sin(Math.PI * e);
    const wx = lerp(a.wx, b.wx, e), wy = lerp(a.wy, b.wy, e), fx = lerp(a.fx, b.fx, e), fy = lerp(a.fy, b.fy, e);
    world.style.transform = `translate3d(${fx - s * wx}px, ${fy - s * wy}px, 0) scale(${s})`;
    const r = k === 0 ? lerp(openR, poolR, e) : poolR * s;
    const D = parseFloat(pool.style.width);
    pool.style.transform = `translate3d(${fx - D / 2}px, ${fy - D / 2}px, 0) scale(${r / poolR})`;
    const q = k + t;
    const v0 = clamp(1 - q / .45);
    open.style.opacity = String(v0);
    open.style.transform = `translate3d(${-(1 - v0) * 60}px, 0, 0)`;
    open.style.pointerEvents = v0 < .5 ? 'none' : '';
    for (let i = 0; i < 6; i++) {
      const v = clamp(1 - Math.abs(q - (i + 1)) / .32);
      const c = cards[i];
      c.style.opacity = String(v);
      c.style.transform = `translate3d(${(1 - v) * (i % 2 ? -36 : 36)}px, ${(1 - v) * 18}px, 0)`;
      c.classList.toggle('on', v > .5);
      notes[i].style.opacity = String(v);
    }
    // neighbours dim while a card rests; one that lies under the card fades out
    const vs = cards.map((_, j) => clamp(1 - Math.abs(q - (j + 1)) / .32));
    dimmers.forEach((el, i) => {
      let o = 1;
      vs.forEach((v, j) => { if (v && j !== i) o -= v * (over[j][i] ? 1 : DIM); });
      o = Math.round(clamp(o) * 100) / 100;
      if (o !== shown[i]) { shown[i] = o; el.style.opacity = String(o); }
    });
    const now = Math.round(q);
    if (now !== last) { last = now; objs.forEach((o, i) => o.classList.toggle('focus', i + 1 === now && Math.abs(q - now) < .1)); }
  };
  const tick = () => { if (!raf) raf = requestAnimationFrame(update); };

  const go = (k: number, smooth = true) => scrollTo({ top: stopY(k), behavior: smooth ? 'smooth' : 'instant' });
  const fromHash = () => {
    const i = stations.findIndex((s) => '#' + s.id === location.hash);
    if (cam && i >= 0) go(i + 1, false);
  };

  // move each object into the world, and back
  const marks = objs.map(() => document.createComment('obj'));
  const enable = () => {
    if (cam) return;
    cam = true;
    root.classList.add('cam');
    objs.forEach((o, i) => { o.before(marks[i]); world.append(o); });
    layout();
    fromHash();
  };
  const disable = () => {
    if (!cam) return;
    cam = false;
    root.classList.remove('cam');
    objs.forEach((o, i) => { marks[i].replaceWith(o); o.style.cssText = o.getAttribute('style')?.match(/--r:[^;]+/)?.[0] ?? ''; });
    dimmers.forEach((el, i) => { el.style.opacity = ''; shown[i] = 1; });
    [open, ...cards, ...notes].forEach((el) => { el.style.opacity = ''; el.style.transform = ''; el.style.pointerEvents = ''; });
    world.style.transform = '';
    layoutCable();
  };
  const choose = () => (mq.matches ? enable() : disable());

  document.addEventListener('click', (ev) => {
    if (!cam) return;
    const el = (ev.target as Element).closest<HTMLElement>('[data-to], [data-go]');
    if (!el) return;
    ev.preventDefault();
    const k = Number(el.dataset.to ?? el.dataset.go);
    go(k);
    history.replaceState(null, '', '#' + stations[k - 1].id);
  });
  document.addEventListener('focusin', (ev) => {
    if (!cam) return;
    const t = ev.target as Element;
    const i = stations.findIndex((s) => s.contains(t));
    const k = i >= 0 ? i + 1 : open.contains(t) ? 0 : -1;
    if (k < 0) return;
    const u = (scrollY - top0) / H;
    if (Math.abs(u - (starts[k] + lens[k] / 2)) > lens[k] / 2) go(k);
  });
  addEventListener('hashchange', fromHash);
  addEventListener('scroll', tick, { passive: true });
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => { choose(); cam ? layout() : layoutCable(); }, 120); });
  mq.addEventListener('change', choose);
  still.addEventListener('change', drawCable);
  addEventListener('themechange', tick);

  choose();
  if (!cam) layoutCable();
  // the browser scrolls to the fragment itself after load; take over for a few frames
  let moved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((t) => addEventListener(t, () => { moved = true; }, { once: true, passive: true }));
  const settle = (n = 0) => { if (!cam || moved) return; fromHash(); if (n < 12) setTimeout(() => settle(n + 1), 40); };
  addEventListener('load', () => { if (cam) { layout(); settle(); } else layoutCable(); });
  document.fonts?.ready.then(() => (cam ? layout() : layoutCable()));
}
