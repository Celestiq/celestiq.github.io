/** "Place your bet": three networks of 100 computers with their practice scores. Tap one, then the reveal: first a
 *  picture of whether each network's 100 models agree (real predictions from the study), then the test accuracy. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { ringAdj, fullAdj, randomAdj, rng, type Adj } from './lib/topology';
import { ink, rgb, useThemeChange } from './lib/ink';
import { fitCanvas } from './lib/loop';
import './bet.css';

export interface Net { id: 'ring' | 'random' | 'full'; name: string; score: string; acc: string; preds: string[] }
interface Props { nets: Net[] }

const N = 100;
const ADJ: Record<Net['id'], () => Adj> = { ring: () => ringAdj(N), random: () => randomAdj(N, 4, rng(4)), full: () => fullAdj(N) };

function drawNet(c: HTMLCanvasElement, A: Adj, id: Net['id']) {
  const { ctx, w } = fitCanvas(c), k = ink();
  ctx.clearRect(0, 0, w, w);
  const R = w * 0.42, pos = Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / N; return [w / 2 + R * Math.cos(a), w / 2 + R * Math.sin(a)]; });
  ctx.strokeStyle = k['wire-b'];
  ctx.globalAlpha = id === 'full' ? 0.09 : id === 'random' ? 0.45 : 0.9;
  ctx.lineWidth = id === 'ring' ? 2 : 0.8;
  ctx.beginPath();
  for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (A[i * N + j]) { ctx.moveTo(pos[i][0], pos[i][1]); ctx.lineTo(pos[j][0], pos[j][1]); }
  ctx.stroke();
  ctx.globalAlpha = 1;
  const r = Math.max(1.6, w / 90);
  ctx.fillStyle = k['lit-ink'];
  ctx.beginPath();
  for (const [x, y] of pos) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  ctx.fill();
}

/** One row per computer, one column per held-out tweet, coloured by that computer's answer. */
function drawAgree(c: HTMLCanvasElement, preds: string[]) {
  const { ctx, w, h } = fitCanvas(c), k = ink();
  const cols = preds[0].length, rows = preds.length;
  const off = document.createElement('canvas');
  off.width = cols; off.height = rows;
  const o = off.getContext('2d')!, img = o.createImageData(cols, rows);
  const hap = rgb(k['wire-c']), sad = rgb(k['wire-b']);
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const col = preds[r][q] === '1' ? hap : sad, p = (r * cols + q) * 4;
    img.data[p] = col[0]; img.data[p + 1] = col[1]; img.data[p + 2] = col[2]; img.data[p + 3] = 255;
  }
  o.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(off, 0, 0, w, h);
}

export default function Bet({ nets }: Props) {
  const [pick, setPick] = useState<Net['id'] | null>(null);
  const netC = useRef<(HTMLCanvasElement | null)[]>([]);
  const agC = useRef<(HTMLCanvasElement | null)[]>([]);
  const adj = useRef<Adj[]>([]);
  const root = useRef<HTMLDivElement>(null);

  const draw = () => {
    nets.forEach((n, i) => {
      adj.current[i] ??= ADJ[n.id]();
      const a = netC.current[i], b = agC.current[i];
      if (a) drawNet(a, adj.current[i], n.id);
      if (b) drawAgree(b, n.preds);
    });
  };
  useEffect(() => {
    draw();
    const ro = new ResizeObserver(() => draw());
    if (root.current) ro.observe(root.current);
    return () => ro.disconnect();
  }, []);
  useThemeChange(draw);

  return (
    <div class="dp-bet mat" ref={root}>
      <div class="cards" role="group" aria-label="Which network made the best AI?">
        {nets.map((n, i) => (
          <button type="button" class={`card${pick ? ' shown' : ''}${pick === n.id ? ' mine' : ''}`} aria-pressed={pick === n.id}
            onClick={() => { if (!pick) setPick(n.id); }}>
            <span class="tape" style={`--r:${[-2, 1.5, -1][i]}deg`}>{n.name}</span>
            <span class="pic">
              <canvas class="net" ref={(el) => { netC.current[i] = el; }} aria-hidden="true" />
              <canvas class="agree" ref={(el) => { agC.current[i] = el; }} aria-hidden="true" />
            </span>
            <span class="row"><span class="k">Practice score</span><b class="v">{n.score}</b></span>
            <span class="row acc"><span class="k">Test accuracy</span><b class="v">{pick ? n.acc : '?'}</b></span>
            {pick === n.id && <span class="note mine-note">your bet</span>}
          </button>
        ))}
      </div>
      <p class={`key${pick ? ' on' : ''}`} aria-hidden={!pick}>
        <span><i class="sw hap" />happy</span><span><i class="sw sad" />sad</span>
        Each row is one computer. Each column is one tweet. A column in one colour means all 100 agree.
      </p>
      <div class="bar" aria-live="polite">
        {pick ? (
          <>
            <p class="say">The ring had the best practice score and the worst test result.</p>
            <p>Test accuracy: ring 68.2%, random 70.7%, all to all 70.6%.</p>
            <p>Each computer had about 33 tweets. In the ring, each one memorised its own.</p>
          </>
        ) : <p class="say">Tap the network you bet on.</p>}
      </div>
    </div>
  );
}
