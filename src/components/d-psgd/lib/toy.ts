/**
 * The live lab's engine: D-PSGD (Lian et al. 2017, Algorithm 1) as in the
 * repo's src/dpsgd.py, on a small synthetic 2D two-class problem. Each node
 * holds a logistic-regression model (w1, w2, b) so its decision boundary is a
 * line. One round, per node: minibatch gradient at the CURRENT weights, then
 * x <- W x, then x_i -= lr * grad_i.
 */
import { type Adj, type Mat, type Rng, rng, fullAdj, randomAdj, ringOver, metropolis, mixingRate, mix } from './topology';

export type Topo = 'ring' | 'random' | 'full';
export const N = 100;
const K = 3;
const MU = [[-0.55, -0.25], [0.55, 0.25]] as const;
const SD = 0.62;
const BATCH = 32;

export interface Data { x: Float32Array; y: Uint8Array; start: Int32Array; len: Int32Array; pos: Float32Array }

function sample(r: Rng, cls: number, out: Float32Array, o: number) {
  out[o] = MU[cls][0] + SD * r.normal();
  out[o + 1] = MU[cls][1] + SD * r.normal();
}

/** Every node gets PER points. Its share of class 1 is 0.5 at skew 0 and is
 *  pulled toward a node-specific extreme (often all one class) as skew -> 1:
 *  label shift, the kind Study 2 had. */
export function makeData(skew: number, seed: number, per = 30): Data {
  const r = rng(seed);
  const x = new Float32Array(N * per * 2), y = new Uint8Array(N * per);
  const start = new Int32Array(N), len = new Int32Array(N), pos = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const own = r.next() < 0.5 ? 0 : 1;
    const extreme = own === 1 ? 1 - 0.35 * r.next() ** 2 : 0.35 * r.next() ** 2;
    const p = 0.5 + skew * (extreme - 0.5);
    start[i] = i * per; len[i] = per;
    let c1 = 0;
    for (let t = 0; t < per; t++) {
      const cls = r.next() < p ? 1 : 0;
      c1 += cls;
      y[i * per + t] = cls;
      sample(r, cls, x, (i * per + t) * 2);
    }
    pos[i] = c1 / per;
  }
  return { x, y, start, len, pos };
}

export function makeTest(seed: number, m = 800) {
  const r = rng(seed);
  const x = new Float32Array(m * 2), y = new Uint8Array(m);
  for (let t = 0; t < m; t++) { y[t] = t % 2; sample(r, y[t], x, t * 2); }
  return { x, y };
}

const sig = (z: number) => 1 / (1 + Math.exp(-z));

export interface Opts { topo: Topo; reshuffle: boolean; lr: number; seed: number }

export class Lab {
  n = N;
  w = new Float64Array(N * K);
  g = new Float64Array(N * K);
  tmp = new Float64Array(N * K);
  A!: Adj;
  W!: Mat;
  rho = 0;
  round = 0;
  removed = new Uint8Array(N);
  r: Rng;
  hist = { round: [] as number[], loss: [] as number[], gap: [] as number[], acc: [] as number[], agree: [] as number[] };
  lossAcc = 0; lossN = 0;
  data: Data; test: { x: Float32Array; y: Uint8Array }; o: Opts;
  constructor(data: Data, test: { x: Float32Array; y: Uint8Array }, o: Opts) {
    this.data = data; this.test = test; this.o = { ...o };
    this.r = rng(o.seed);
    this.setTopo(o.topo);
  }
  active() { const a: number[] = []; for (let i = 0; i < N; i++) if (!this.removed[i]) a.push(i); return a; }
  baseAdj(t: Topo): Adj {
    const act = this.active();
    if (t === 'ring') return this.o.reshuffle ? ringOver(this.r.permutation(act.length).map((p) => act[p]), N) : ringOver(act, N);
    if (t === 'full') { const A = fullAdj(N); this.isolateRemoved(A); return A; }
    return randomAdj(N, 4, this.r, act);
  }
  isolateRemoved(A: Adj) {
    for (let i = 0; i < N; i++) if (this.removed[i]) for (let j = 0; j < N; j++) { A[i * N + j] = 0; A[j * N + i] = 0; }
  }
  setTopo(t: Topo) { this.o.topo = t; this.A = this.baseAdj(t); this.rebuild(); }
  rebuild() { this.W = metropolis(this.A, N); this.rho = mixingRate(this.W, N); }
  dynamic() { return this.o.reshuffle && this.o.topo !== 'full'; }
  toggleEdge(i: number, j: number) {
    if (i === j || this.removed[i] || this.removed[j]) return;
    const v = this.A[i * N + j] ? 0 : 1;
    this.A[i * N + j] = v; this.A[j * N + i] = v; this.rebuild();
  }
  toggleRemoved(i: number) {
    this.removed[i] = this.removed[i] ? 0 : 1;
    if (this.removed[i]) { this.isolateRemoved(this.A); this.rebuild(); }
    else this.A = this.baseAdj(this.o.topo), this.rebuild();
  }

  step() {
    if (this.dynamic()) {
      this.A = this.baseAdj(this.o.topo);
      this.W = metropolis(this.A, N);
      // A reshuffled ring has ring's rho every round; a fresh random graph does not, so sample it.
      if (this.o.topo === 'random' && this.round % 10 === 0) this.rho = mixingRate(this.W, N);
    }
    const { x, y, start, len } = this.data, w = this.w, g = this.g;
    let lossSum = 0, cnt = 0;
    for (let i = 0; i < N; i++) {
      let g0 = 0, g1 = 0, g2 = 0, l = 0;
      const w0 = w[i * K], w1 = w[i * K + 1], b = w[i * K + 2];
      for (let t = 0; t < BATCH; t++) {
        const s = start[i] + this.r.int(len[i]);
        const a = x[s * 2], c = x[s * 2 + 1], yy = y[s];
        const p = sig(w0 * a + w1 * c + b);
        const e = p - yy;
        g0 += e * a; g1 += e * c; g2 += e;
        l += -Math.log(yy ? Math.max(p, 1e-12) : Math.max(1 - p, 1e-12));
      }
      g[i * K] = g0 / BATCH; g[i * K + 1] = g1 / BATCH; g[i * K + 2] = g2 / BATCH;
      if (!this.removed[i]) { lossSum += l / BATCH; cnt++; }
    }
    mix(this.W, N, w, K, this.tmp);
    const lr = this.o.lr;
    for (let q = 0; q < N * K; q++) w[q] = this.tmp[q] - lr * g[q];
    this.round++;
    this.lossAcc += lossSum / Math.max(1, cnt); this.lossN++;
  }

  /** Mean squared distance of each node's weights from the node mean (repo's _consensus_gap). */
  gap() {
    const act = this.active(), m = [0, 0, 0];
    for (const i of act) for (let c = 0; c < K; c++) m[c] += this.w[i * K + c] / act.length;
    let s = 0;
    for (const i of act) for (let c = 0; c < K; c++) s += (this.w[i * K + c] - m[c]) ** 2;
    return s / act.length;
  }
  /** Mean test accuracy over node models, and the share of test points on which all of them agree. */
  evalAcc() {
    const { x, y } = this.test, m = y.length, act = this.active();
    let acc = 0, agree = 0;
    const first = new Uint8Array(m), same = new Uint8Array(m).fill(1);
    act.forEach((i, idx) => {
      const w0 = this.w[i * K], w1 = this.w[i * K + 1], b = this.w[i * K + 2];
      let c = 0;
      for (let t = 0; t < m; t++) {
        const pr = w0 * x[t * 2] + w1 * x[t * 2 + 1] + b > 0 ? 1 : 0;
        if (pr === y[t]) c++;
        if (idx === 0) first[t] = pr; else if (pr !== first[t]) same[t] = 0;
      }
      acc += c / m;
    });
    for (let t = 0; t < m; t++) agree += same[t];
    return { acc: acc / act.length, agree: agree / m };
  }
  log() {
    const { acc, agree } = this.evalAcc();
    this.hist.round.push(this.round);
    this.hist.loss.push(this.lossN ? this.lossAcc / this.lossN : NaN);
    this.hist.gap.push(this.gap());
    this.hist.acc.push(acc);
    this.hist.agree.push(agree);
    this.lossAcc = 0; this.lossN = 0;
  }
  predictAt(i: number, px: number, py: number) {
    return this.w[i * K] * px + this.w[i * K + 1] * py + this.w[i * K + 2] > 0 ? 1 : 0;
  }
}
