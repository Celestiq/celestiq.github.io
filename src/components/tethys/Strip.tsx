/** The record as a short paper strip. Each line shows its fingerprint; a drawn link joins it to the line before. */
import type { Entry } from './sim/chain';
import { say } from './record';

export interface StripState {
  seqs: number[];
  picked: number | null;
  before: string | null;     // the line as it was written
  checked: number;           // lines up to this seq passed the check
  broken: number | null;
  recomputed: string | null;
}

interface Props { log: Entry[]; st: StripState; onPick: (seq: number) => void; }

function Link({ broken }: { broken?: boolean }) {
  return (
    <svg viewBox="0 0 24 26" class={`rs-link${broken ? ' broken' : ''}`} aria-hidden="true">
      {broken
        ? <><path d="M8 1 v6 a4 4 0 0 0 8 0 v-6" /><path d="M8 25 v-6 a4 4 0 0 1 8 0 v6" /><path d="M4 11 l4 2 M20 15 l-4 -2" /></>
        : <><rect x="7" y="1" width="10" height="14" rx="5" /><rect x="7" y="11" width="10" height="14" rx="5" /></>}
    </svg>
  );
}

export default function Strip({ log, st, onPick }: Props) {
  const rows = st.seqs.map((s) => log.find((e) => e.seq === s)).filter(Boolean) as Entry[];
  const picking = st.picked === null;
  return (
    <div class="rs" role="group" aria-labelledby="rs-h">
      <div class="rs-paper">
        <h3 id="rs-h" class="rs-h">The record</h3>
        {picking && (
          <div class="rs-hint" aria-hidden="true">
            <p class="note">Tap a line</p>
            <svg viewBox="0 0 60 70"><path d="M44 4 C 50 30, 40 52, 12 62 M12 62 l12 -1 M12 62 l6 -10" /></svg>
          </div>
        )}
        <ol>
          {rows.map((e, i) => {
            const isBroken = st.broken === e.seq;
            const after = st.broken !== null && e.seq > st.broken;
            const ok = !isBroken && !after && st.checked >= e.seq;
            const linkBroken = st.broken !== null && rows[i - 1]?.seq === st.broken;
            return (
              <li class={`${isBroken ? 'broken' : ''}${after ? ' after' : ''}${ok ? ' ok' : ''}`}>
                {i > 0 && <Link broken={linkBroken} />}
                <button type="button" disabled={!picking || i === rows.length - 1} onClick={() => onPick(e.seq)} aria-label={picking && i < rows.length - 1 ? `Change this line: ${say(e)}` : undefined}>
                  <span class="rs-fp tx-mono">
                    {isBroken && st.recomputed ? <><s>{e.hash.slice(0, 6)}</s> <b>{st.recomputed.slice(0, 6)}</b></> : (e.hash ? e.hash.slice(0, 6) : '------')}
                  </span>
                  <span class="rs-text">
                    {st.picked === e.seq && st.before ? <><s>{st.before}</s> <em class="rs-new">{say(e)}</em></> : say(e)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
