/**
 * The hero's card index, spilled on the mat: one small card per scheme, drawn on a canvas.
 * A metal ruler sweeps across; cards that do not fit are pushed off the right edge.
 * The canvas only animates while something moves.
 */

export interface Box { x: number; y: number; w: number; h: number; r: number }

function rng(seed: number) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
}

export class Spill {
  readonly n: number;
  private ctx: CanvasRenderingContext2D;
  private W = 0; private H = 0; private F = 0; private dpr = 1;
  private cw = 18; private ch = 12;
  private u: Float32Array; private v: Float32Array; private rot: Float32Array; private sp: Float32Array; private dy: Float32Array;
  /** 1 on the mat, 0 gone */
  private on: Uint8Array;
  /** time the ruler touched a leaving card, or 0 */
  private t0: Float64Array;
  /** time a returning card starts to come back, or 0 */
  private back: Float64Array;
  /** cards gathered into a small stack: target position and start time */
  private gx = new Float32Array(0); private gy = new Float32Array(0); private gr = new Float32Array(0); private gt = new Float64Array(0); private gd = new Uint8Array(0);
  private hide = new Set<number>();
  private sprite: HTMLCanvasElement | null = null;
  private col = { ink: '#000', paper: '#fff', line: '#c00', soft: '#888', shadow: 'rgba(0,0,0,.3)', metal: '#ccc', metal2: '#eee' };
  private raf = 0;
  private ruler = -1e9;
  private sweepStart = 0;
  private sweepDur = 1100;
  private onDone: (() => void) | null = null;
  private keep: Uint8Array | null = null;
  onProgress?: (p: number) => void;
  reduced = false;

  constructor(private canvas: HTMLCanvasElement, n: number) {
    this.n = n;
    this.ctx = canvas.getContext('2d')!;
    const r = rng(3148);
    this.u = new Float32Array(n); this.v = new Float32Array(n); this.rot = new Float32Array(n);
    this.sp = new Float32Array(n); this.dy = new Float32Array(n);
    this.on = new Uint8Array(n).fill(1);
    this.t0 = new Float64Array(n); this.back = new Float64Array(n);
    this.gx = new Float32Array(n); this.gy = new Float32Array(n); this.gr = new Float32Array(n); this.gt = new Float64Array(n); this.gd = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      // a spill: mostly even, a little denser towards the middle
      const a = r(), b = r();
      this.u[i] = 0.5 + (a - 0.5) * (0.92 + 0.16 * r());
      this.v[i] = 0.5 + (b - 0.5) * (0.92 + 0.16 * r());
      this.rot[i] = (r() - 0.5) * 0.9;
      this.sp[i] = 1.25 + r() * 0.7;
      this.dy[i] = (r() - 0.5) * 0.12;
    }
    this.colours();
  }

  colours() {
    const s = getComputedStyle(document.documentElement);
    const g = (k: string) => s.getPropertyValue(k).trim();
    // paper on the mat is lamp-lit: --lit colours (docs/DESIGN.md, paper under the lamp)
    this.col = { ink: g('--lit-ink'), paper: g('--lit'), line: g('--wire-a'), soft: g('--lit-soft'), shadow: g('--shadow'), metal: g('--metal'), metal2: g('--metal-2') };
    this.sprite = null;
  }

  /** h is the canvas height; floor is the height the cards may cover (the panel sits below it). */
  resize(w: number, h: number, floor = h) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = w; this.H = h; this.F = floor;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
    // cover the surface about two and a half times over
    const area = (2.6 * w * floor) / this.n;
    this.cw = Math.max(13, Math.min(28, Math.sqrt(area * 1.5)));
    this.ch = this.cw / 1.5;
    this.sprite = null;
    this.draw();
  }

  private makeSprite() {
    const { cw, ch, dpr } = this;
    const c = document.createElement('canvas');
    const pad = 3;
    c.width = Math.ceil((cw + pad * 2) * dpr); c.height = Math.ceil((ch + pad * 2) * dpr);
    const x = c.getContext('2d')!;
    x.scale(dpr, dpr);
    x.fillStyle = this.col.shadow; x.fillRect(pad + 1.6, pad + 1.6, cw, ch);
    x.fillStyle = this.col.paper; x.fillRect(pad, pad, cw, ch);
    x.lineWidth = 1; x.strokeStyle = this.col.ink; x.globalAlpha = 0.55; x.strokeRect(pad + 0.5, pad + 0.5, cw - 1, ch - 1);
    x.globalAlpha = 0.9; x.strokeStyle = this.col.line; x.beginPath(); x.moveTo(pad + 2, pad + ch * 0.3); x.lineTo(pad + cw - 2, pad + ch * 0.3); x.stroke();
    x.globalAlpha = 0.45; x.strokeStyle = this.col.soft;
    for (const f of [0.55, 0.78]) { x.beginPath(); x.moveTo(pad + 2.5, pad + ch * f); x.lineTo(pad + cw * (f > 0.6 ? 0.6 : 0.85), pad + ch * f); x.stroke(); }
    this.sprite = c;
  }

  /** Where a card sits now, in css pixels, for the readable card that grows out of it. */
  box(d: number): Box {
    return { x: this.u[d] * this.W, y: this.v[d] * this.F, w: this.cw, h: this.ch, r: this.rot[d] };
  }

  setHidden(ds: number[]) { this.hide = new Set(ds); this.draw(); }

  alive(): number { let c = 0; for (let i = 0; i < this.n; i++) c += this.on[i]; return c; }

  /** Sweep away every card that is on the mat and not in keep. */
  sweep(keep: Uint8Array, done: () => void) {
    cancelAnimationFrame(this.raf);
    this.finishAll();
    this.keep = keep;
    this.onDone = done;
    if (this.reduced) {
      for (let i = 0; i < this.n; i++) if (!keep[i]) this.on[i] = 0;
      this.onProgress?.(1); this.draw(); this.keep = null; const f = this.onDone; this.onDone = null; f?.();
      return;
    }
    this.sweepStart = performance.now();
    this.t0.fill(0);
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Move the given cards into a neat stack whose bottom-left corner is at (x, y). Returns the stack's width. */
  gather(ds: number[], x: number, y: number): number {
    const now = performance.now();
    const step = 3, shown = Math.min(ds.length, 14);
    ds.forEach((d, k) => {
      const j = Math.min(k, shown - 1);
      this.gx[d] = x + this.cw / 2 + j * step; this.gy[d] = y - this.ch / 2 - j * 0.8; this.gr[d] = (j % 2 ? 1 : -1) * 0.05;
      this.gd[d] = 1; this.gt[d] = this.reduced ? 0 : now + k * 12;
    });
    if (this.reduced) this.draw(); else { cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick); }
    return this.cw + (shown - 1) * step;
  }

  /** Bring every card back from the right edge. */
  reset(done?: () => void) {
    cancelAnimationFrame(this.raf);
    this.hide.clear(); this.gd.fill(0); this.gt.fill(0);
    this.t0.fill(0); this.keep = null; this.onDone = null; this.ruler = -1e9;
    const now = performance.now();
    for (let i = 0; i < this.n; i++) {
      if (!this.on[i]) this.back[i] = this.reduced ? 0 : now + (1 - this.u[i]) * 380 + Math.random() * 120;
      this.on[i] = 1;
    }
    if (this.reduced) { this.back.fill(0); this.draw(); done?.(); return; }
    this.onDone = done ?? null;
    this.sweepStart = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private finishAll() {
    for (let i = 0; i < this.n; i++) {
      if (this.t0[i]) this.on[i] = 0;
      this.back[i] = 0;
    }
    this.t0.fill(0);
    this.ruler = -1e9;
  }

  private tick = (now: number) => {
    let moving = false;
    if (this.sweepStart) {
      const p = Math.min(1, (now - this.sweepStart) / this.sweepDur);
      this.ruler = -30 + (this.W + 80) * p;
      this.onProgress?.(p);
      const keep = this.keep!;
      for (let i = 0; i < this.n; i++) {
        if (!this.on[i] || keep[i] || this.t0[i]) continue;
        if (this.u[i] * this.W - this.cw * 0.6 <= this.ruler + 8) this.t0[i] = now;
      }
      moving = p < 1;
      // a card is gone once it has left the mat
      for (let i = 0; i < this.n; i++) {
        if (!this.t0[i]) continue;
        if (this.leftX(i, now) > this.W + this.cw) { this.on[i] = 0; this.t0[i] = 0; } else moving = true;
      }
      if (!moving) { this.sweepStart = 0; this.ruler = -1e9; }
    } else {
      for (let i = 0; i < this.n; i++) if (this.back[i]) { if (now - this.back[i] >= 650) this.back[i] = 0; else moving = true; }
      for (let i = 0; i < this.n; i++) if (this.gt[i]) { if (now - this.gt[i] >= 600) this.gt[i] = 0; else moving = true; }
    }
    this.draw(now);
    if (moving) this.raf = requestAnimationFrame(this.tick);
    else { this.keep = null; const f = this.onDone; this.onDone = null; f?.(); }
  };

  private leftX(i: number, now: number) {
    const dt = now - this.t0[i];
    const v = ((this.W + 80) / this.sweepDur) * this.sp[i];
    return this.u[i] * this.W + dt * v * (0.7 + Math.min(1, dt / 500) * 0.5);
  }

  draw(now = performance.now()) {
    const { ctx, dpr, W, H, cw } = this;
    if (!W) return;
    if (!this.sprite) this.makeSprite();
    const s = this.sprite!;
    const sw = s.width / dpr, sh = s.height / dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (let i = 0; i < this.n; i++) {
      if (!this.on[i] || this.hide.has(i)) continue;
      let x = this.u[i] * W, y = this.v[i] * this.F, r = this.rot[i];
      if (this.t0[i]) {
        const dt = now - this.t0[i];
        x = this.leftX(i, now);
        y += dt * this.dy[i];
        r += dt * 0.0016 * (this.dy[i] > 0 ? 1 : -1);
      } else if (this.gd[i]) {
        const p = this.gt[i] ? Math.max(0, Math.min(1, (now - this.gt[i]) / 600)) : 1;
        const e = 1 - Math.pow(1 - p, 3);
        x += (this.gx[i] - x) * e; y += (this.gy[i] - y) * e; r += (this.gr[i] - r) * e;
      } else if (this.back[i]) {
        const p = Math.max(0, Math.min(1, (now - this.back[i]) / 650));
        const e = 1 - Math.pow(1 - p, 3);
        x = W + cw * 2 + (x - W - cw * 2) * e;
        r += (1 - e) * 0.8;
        if (now < this.back[i]) continue;
      }
      const c = Math.cos(r) * dpr, sn = Math.sin(r) * dpr;
      ctx.setTransform(c, sn, -sn, c, x * dpr, y * dpr);
      ctx.drawImage(s, -sw / 2, -sh / 2, sw, sh);
    }
    if (this.ruler > -100) this.drawRuler(this.ruler);
  }

  private drawRuler(x: number) {
    const { ctx, dpr, H } = this;
    const w = 18;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.col.shadow; ctx.fillRect(x + 5, -10, w, H + 20);
    ctx.fillStyle = this.col.metal2; ctx.fillRect(x, -10, w, H + 20);
    ctx.lineWidth = 2.5; ctx.strokeStyle = this.col.ink; ctx.strokeRect(x, -10, w, H + 20);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let y = 4; y < H; y += 8) { const l = y % 40 === 4 ? 9 : 5; ctx.moveTo(x + w, y); ctx.lineTo(x + w - l, y); }
    ctx.stroke();
  }
}
