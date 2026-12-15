/**
 * Port of src/topology.py from the d-psgd repo. Matrices are dense n*n
 * Float64Array, row-major. The repo's random graph uses NumPy's generator,
 * so the same seed draws a different graph here; the construction is the same.
 */

export type Mat = Float64Array;

/** Small seeded PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => {
    const u = 1 - next(), v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const int = (n: number) => Math.floor(next() * n);
  const permutation = (n: number) => {
    const p = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = int(i + 1); [p[i], p[j]] = [p[j], p[i]]; }
    return p;
  };
  return { next, normal, int, permutation };
}
export type Rng = ReturnType<typeof rng>;

/** Adjacency as a symmetric 0/1 matrix stored in a Uint8Array. */
export type Adj = Uint8Array;

export function ringOver(order: number[], n: number): Adj {
  const A = new Uint8Array(n * n);
  const m = order.length;
  if (m < 2) return A;
  for (let p = 0; p < m; p++) {
    const i = order[p], j = order[(p + 1) % m];
    if (i !== j) { A[i * n + j] = 1; A[j * n + i] = 1; }
  }
  return A;
}

export const ringAdj = (n: number) => ringOver(Array.from({ length: n }, (_, i) => i), n);

export function fullAdj(n: number): Adj {
  const A = new Uint8Array(n * n).fill(1);
  for (let i = 0; i < n; i++) A[i * n + i] = 0;
  return A;
}

/** make_random_graph_W's graph: each node picks k random others, every pick
 *  becomes an undirected edge, so degrees are irregular and average near 2k. */
export function randomAdj(n: number, k: number, r: Rng, members?: number[]): Adj {
  const A = new Uint8Array(n * n);
  const nodes = members ?? Array.from({ length: n }, (_, i) => i);
  for (const i of nodes) {
    const others = nodes.filter((j) => j !== i);
    for (let t = 0; t < Math.min(k, others.length); t++) {
      const s = t + r.int(others.length - t);
      [others[t], others[s]] = [others[s], others[t]];
      const j = others[t];
      A[i * n + j] = 1; A[j * n + i] = 1;
    }
  }
  return A;
}

/** Metropolis-Hastings weights, as in make_random_graph_W:
 *  W_ij = 1/(1+max(deg_i,deg_j)) on edges, self-weight is the leftover mass.
 *  On a ring this gives exactly 1/3 each (make_ring_W); on the complete graph
 *  exactly 1/n each (make_fully_connected_W). An isolated node keeps W_ii = 1. */
export function metropolis(A: Adj, n: number): Mat {
  const deg = new Int32Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) deg[i] += A[i * n + j];
  const W = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      if (A[i * n + j]) { const w = 1 / (1 + Math.max(deg[i], deg[j])); W[i * n + j] = w; s += w; }
    }
    W[i * n + i] = 1 - s;
  }
  assertValid(W, n);
  return W;
}

export function assertValid(W: Mat, n: number, atol = 1e-8) {
  for (let i = 0; i < n; i++) {
    let r = 0, c = 0;
    for (let j = 0; j < n; j++) {
      r += W[i * n + j]; c += W[j * n + i];
      if (Math.abs(W[i * n + j] - W[j * n + i]) > atol) throw new Error('W must be symmetric');
      if (W[i * n + j] < -atol) throw new Error('W must be nonnegative');
    }
    if (Math.abs(r - 1) > atol || Math.abs(c - 1) > atol) throw new Error('W must be doubly stochastic');
  }
}

export function degrees(A: Adj, n: number) {
  const d = new Int32Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) d[i] += A[i * n + j];
  return d;
}

/** mixing_rate: rho = (second-largest |eigenvalue| of W)^2. */
export function mixingRate(W: Mat, n: number): number {
  const ev = symEigenvalues(W, n).map(Math.abs).sort((a, b) => b - a);
  return ev[1] ** 2;
}

/** Eigenvalues of a symmetric matrix: Householder tridiagonalisation, then
 *  implicit QL (the eigvalsh route, without eigenvectors). */
export function symEigenvalues(Win: Mat, n: number): number[] {
  const a: Float64Array[] = [];
  for (let i = 0; i < n; i++) a.push(Win.slice(i * n, i * n + n));
  const d = new Float64Array(n), e = new Float64Array(n);
  for (let i = n - 1; i > 0; i--) {
    const l = i - 1;
    let h = 0, scale = 0;
    if (l > 0) {
      for (let k = 0; k <= l; k++) scale += Math.abs(a[i][k]);
      if (scale === 0) e[i] = a[i][l];
      else {
        for (let k = 0; k <= l; k++) { a[i][k] /= scale; h += a[i][k] * a[i][k]; }
        let f = a[i][l];
        const g = f >= 0 ? -Math.sqrt(h) : Math.sqrt(h);
        e[i] = scale * g; h -= f * g; a[i][l] = f - g; f = 0;
        for (let j = 0; j <= l; j++) {
          let gg = 0;
          for (let k = 0; k <= j; k++) gg += a[j][k] * a[i][k];
          for (let k = j + 1; k <= l; k++) gg += a[k][j] * a[i][k];
          e[j] = gg / h; f += e[j] * a[i][j];
        }
        const hh = f / (h + h);
        for (let j = 0; j <= l; j++) {
          const ff = a[i][j]; const gg = (e[j] -= hh * ff);
          for (let k = 0; k <= j; k++) a[j][k] -= ff * e[k] + gg * a[i][k];
        }
      }
    } else e[i] = a[i][l];
    d[i] = h;
  }
  for (let i = 0; i < n; i++) d[i] = a[i][i];
  for (let i = 1; i < n; i++) e[i - 1] = e[i];
  e[n - 1] = 0;
  for (let l = 0; l < n; l++) {
    let iter = 0, m: number;
    do {
      for (m = l; m < n - 1; m++) {
        const dd = Math.abs(d[m]) + Math.abs(d[m + 1]);
        if (Math.abs(e[m]) <= 1e-15 * dd) break;
      }
      if (m !== l) {
        if (iter++ === 60) break;
        let g = (d[l + 1] - d[l]) / (2 * e[l]);
        let r = Math.hypot(g, 1);
        g = d[m] - d[l] + e[l] / (g + (g >= 0 ? Math.abs(r) : -Math.abs(r)));
        let s = 1, c = 1, p = 0, i: number;
        for (i = m - 1; i >= l; i--) {
          let f = s * e[i]; const b = c * e[i];
          e[i + 1] = r = Math.hypot(f, g);
          if (r === 0) { d[i + 1] -= p; e[m] = 0; break; }
          s = f / r; c = g / r; g = d[i + 1] - p;
          r = (d[i] - g) * s + 2 * c * b;
          d[i + 1] = g + (p = s * r); g = c * r - b;
        }
        if (r === 0 && i >= l) continue;
        d[l] -= p; e[l] = g; e[m] = 0;
      }
    } while (m !== l);
  }
  return Array.from(d);
}

/** x <- W x for k-dimensional rows. */
export function mix(W: Mat, n: number, x: Float64Array, k: number, out: Float64Array) {
  out.fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const w = W[i * n + j];
      if (w === 0) continue;
      for (let c = 0; c < k; c++) out[i * k + c] += w * x[j * k + c];
    }
  }
}
