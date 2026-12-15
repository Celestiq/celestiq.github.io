/** The recorded run of scripts/demo.sh, replayed line by line at its own speed. */
import { useEffect, useRef, useState } from 'preact/hooks';
import runUrl from './demo-run.json?url';

type Line = [number, 'script' | 'coturn' | 'rs' | 'device-a' | 'device-b', string, 0 | 1];
export interface Milestone { t: number; label: string }

export default function Recording({ milestones, end }: { milestones: Milestone[]; end: number }) {
  const [lines, setLines] = useState<Line[] | null>(null);
  const [err, setErr] = useState('');
  const [t, setT] = useState(end);
  const [playing, setPlaying] = useState(false);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef(true);

  useEffect(() => {
    fetch(runUrl).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { lines: Line[] }) => setLines(d.lines)).catch((e: Error) => setErr(e.message));
    const io = new IntersectionObserver(([e]) => { seen.current = e.isIntersecting; });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0, prev = performance.now();
    const tick = (now: number) => {
      const dt = (now - prev) / 1000; prev = now;
      if (seen.current && !document.hidden) {
        let stop = false;
        setT((x) => { const n = x + dt; if (n >= end) { stop = true; return end; } return n; });
        if (stop) { setPlaying(false); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const shown = (lines ?? []).filter((l) => l[0] <= t + 1e-6 && (all || !l[3]));
  useEffect(() => { const b = box.current; if (b && t < end) b.scrollTop = b.scrollHeight; }, [shown.length, all]);
  const debug = lines ? lines.filter((l) => l[3]).length : 0;
  const play = () => { if (playing) return setPlaying(false); if (t >= end) setT(0); setPlaying(true); };

  return (
    <div class="rec">
      <div class="rec-ctl">
        <button type="button" class="btn" onClick={play} disabled={!lines}>{playing ? 'Pause' : t >= end ? 'Play the run' : 'Play'}</button>
        <label class="rec-all"><input type="checkbox" checked={all} onChange={(e) => setAll((e.target as HTMLInputElement).checked)} /> Show {debug.toLocaleString('en')} debug lines</label>
        <p class="rec-clock" aria-live="off">{t.toFixed(2)} s</p>
      </div>
      <ol class="rec-marks">
        {milestones.map((m) => (
          <li key={m.label}><button type="button" class={t >= m.t ? 'past' : ''} onClick={() => { setPlaying(false); setT(m.t); }}><b>{m.t.toFixed(2)} s</b> {m.label}</button></li>
        ))}
      </ol>
      <div class="rec-log" ref={box} tabIndex={0} aria-label="Recorded output">
        {err ? <p class="rec-msg">The recording did not load ({err}).</p>
          : !lines ? <p class="rec-msg">Loading the recording.</p>
            : shown.map((l, i) => (
              <div key={i} class={`rec-l s-${l[1]}`}>
                <span class="rec-t">{l[0].toFixed(3)}</span>
                <span class="rec-s">{l[1] === 'script' ? 'demo.sh' : l[1]}</span>
                <span class="rec-x">{l[2]}</span>
              </div>
            ))}
      </div>
    </div>
  );
}
