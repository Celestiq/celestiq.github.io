/** The full decision log. Tap a line to rewrite it, then check the chain of fingerprints. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { sim } from './sim/engine';
import { verify, type Entry, type Verdict } from './sim/chain';
import { say, STORY } from './record';
import { plain } from './plain';

export default function Ledger({ entries }: { entries: Entry[] }) {
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const sig = entries.map((e) => e.seq + e.detail + e.hash).join('|');
  useEffect(() => setVerdict(null), [sig]);
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight; }, [entries.length]);

  const check = async () => {
    if (entries.some((e) => !e.hash)) return;
    setEditing(null);
    const r = await verify(entries.slice());
    setVerdict(r);
    if (!r.ok) list.current?.querySelector(`[data-seq="${r.broken}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const broken = verdict && !verdict.ok ? verdict.broken : null;
  const edit = editing !== null ? entries.find((e) => e.seq === editing) : undefined;

  return (
    <div class="lg">
      <p class="pg-soft">Each line stores a fingerprint, a SHA-256 hash of the line and of the fingerprint before it.</p>
      <ol class="lg-rows" ref={list} aria-label="The record, oldest first">
        {entries.map((e) => (
          <li data-seq={e.seq} class={`${broken === e.seq ? 'broken' : ''}${broken !== null && e.seq > broken ? ' after' : ''}${sim.edited(e.seq) ? ' edited' : ''}`}>
            <button type="button" onClick={() => { setEditing(editing === e.seq ? null : e.seq); setDraft(e.detail); }} aria-expanded={editing === e.seq}>
              <span class="tx-mono lg-fp">{e.hash ? e.hash.slice(0, 8) : '--------'}</span>
              <span class="lg-say">{STORY.includes(e.kind) ? say(e) : e.kind.replace('_', ' ')}</span>
              <span class="tx-mono lg-detail">{plain(e.detail)}</span>
            </button>
          </li>
        ))}
      </ol>
      {edit && (
        <div class="lg-edit">
          <label for="lg-draft">Rewrite line {edit.seq}</label>
          <textarea id="lg-draft" class="tx-mono" rows={3} value={draft} spellcheck={false} onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)} />
          <div class="pg-two">
            <button type="button" class="btn quiet" onClick={() => { sim.tamper(edit.seq, draft); setEditing(null); }}>Save it</button>
            <button type="button" class="btn quiet" onClick={() => { sim.remove(edit.seq); setEditing(null); }}>Delete the line</button>
            <button type="button" class="btn text" onClick={() => setEditing(null)}>Cancel</button>
          </div>
        </div>
      )}
      <div class="pg-two">
        <button type="button" class="btn quiet" onClick={() => void check()}>Check the record</button>
        {sim.tampered && <button type="button" class="btn text" onClick={() => sim.restore()}>Undo my changes</button>}
      </div>
      <p class="lg-verdict" role="status" aria-live="polite">
        {verdict === null ? '' : verdict.ok ? `All ${verdict.entries} lines match their fingerprints.` : `The chain breaks at line ${verdict.broken}. Someone changed or removed a line after it was written.`}
      </p>
    </div>
  );
}
