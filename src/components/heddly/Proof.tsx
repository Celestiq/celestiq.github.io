/** One more thing: a rubber stamp that will not land on an answer with no quote. The rule is a copy of the
 *  database check; in the product it runs in Postgres. */
import { useRef, useState } from 'preact/hooks';
import Guide, { type Step } from '../bench/Guide';

const MSG = 'Our offer took nine days to approve, and she nearly signed somewhere else.';
const QUOTE = 'Our offer took nine days to approve';
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function Proof() {
  const [quoted, setQuoted] = useState(false);
  const [saved, setSaved] = useState(false);
  const [refused, setRefused] = useState(false);
  const stamp = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const bubble = useRef<HTMLElement>(null);
  const shade = useRef<SVGRectElement>(null);
  const spot = useRef<HTMLSpanElement>(null);

  /** Top-down: the stamp hovers off the corner. Coming down it moves onto the card, grows smaller,
   *  and its shadow tucks in under it. Refused, it stops short and bounces back. */
  const REST = 'translate(34px, 30px) scale(1.1)';
  async function press(lands: boolean) {
    const st = stamp.current!, sh = shade.current!, sp = spot.current!;
    if (still()) return;
    // Where the stamp lands: the empty corner of the card, measured from layout (transforms do not count).
    const dx = sp.offsetLeft - st.offsetLeft, dy = sp.offsetTop - st.offsetTop;
    const at = (f: number, sc: number, r = 0) => `translate(${34 + (dx - 34) * f}px, ${30 + (dy - 30) * f}px) scale(${sc}) rotate(${r}deg)`;
    if (lands) {
      const k = { duration: 1300, easing: 'cubic-bezier(.45,0,.25,1)' };
      sh.animate([{ transform: 'none' }, { transform: 'none', offset: .35 }, { transform: 'translate(-8px,-9px)', offset: .55 }, { transform: 'translate(-8px,-9px)', offset: .68 }, { transform: 'none', offset: .8 }, { transform: 'none' }], k);
      await st.animate([
        { transform: at(0, 1.1) }, { transform: at(1, 1.1), offset: .35 }, { transform: at(1, .96), offset: .55 },
        { transform: at(1, .96), offset: .68 }, { transform: at(1, 1.1), offset: .8 }, { transform: at(0, 1.1) },
      ], k).finished;
    } else {
      const k = { duration: 1300, easing: 'ease-in-out' };
      card.current!.animate([{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 380, delay: 560 });
      await st.animate([
        { transform: at(0, 1.1) }, { transform: at(1, 1.1), offset: .35 }, { transform: at(1, 1.03), offset: .47 },
        { transform: at(.94, 1.12, 8), offset: .58 }, { transform: at(.9, 1.1, -4), offset: .72 }, { transform: at(0, 1.1) },
      ], k).finished;
    }
  }

  async function addQuote() {
    setQuoted(true);
    if (still()) return;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const q = slot.current?.querySelector('q');
    if (!q || !bubble.current) return;
    const from = bubble.current.getBoundingClientRect(), to = q.getBoundingClientRect();
    await q.animate([
      { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)`, opacity: .2 },
      { transform: 'none', opacity: 1 },
    ], { duration: 700, easing: 'cubic-bezier(.2,.75,.15,1)' }).finished;
  }

  const steps: Step[] = [
    { press: 'Save it', run: async () => { await press(false); setRefused(true); }, result: 'Refused. Each answer needs a quote from the chat.' },
    { press: 'Add the quote', run: async () => { setRefused(false); await addQuote(); }, result: 'The quote is in. It points to message 4 of the chat.' },
    { press: 'Save it', run: async () => { await press(true); setSaved(true); }, result: 'Saved. The answer and the words it came from go into the table together.' },
  ];

  return (
    <Guide steps={steps} start="This answer has no quote yet." onReset={() => { setQuoted(false); setSaved(false); setRefused(false); }}>
      <div class="pf">
        <figure class="pf-chat">
          <figcaption>Message 4 of the chat</figcaption>
          <p><mark ref={bubble} class={quoted ? 'on' : ''}>{QUOTE}</mark>{MSG.slice(QUOTE.length)}</p>
        </figure>
        <div class={`pf-card${refused ? ' no' : ''}${saved ? ' yes' : ''}`} ref={card}>
          <p class="pf-g">What almost went wrong?</p>
          <p class="pf-a">The offer was slow to approve.</p>
          <div class={`pf-slot${quoted ? ' full' : ''}`} ref={slot}>
            <span class="pf-l">Quote</span>
            {quoted ? <q>{QUOTE}</q> : <span class="pf-empty">{refused ? 'Missing' : 'Empty'}</span>}
          </div>
          <span class="pf-spot" ref={spot} aria-hidden="true" />
          {saved ? <span class="pf-ink" aria-hidden="true">Saved</span> : null}
          <div class="pf-stamp" ref={stamp} aria-hidden="true">
            <svg viewBox="0 0 130 100">
              <rect class="shade" ref={shade} x="18" y="20" width="110" height="76" rx="7" />
              <rect class="rubber" x="8" y="12" width="110" height="76" rx="7" />
              <rect class="base" x="6" y="6" width="110" height="76" rx="7" />
              <path class="grain" d="M16 22h28M74 70h30M18 66h16" />
              <circle class="knob" cx="61" cy="44" r="23" />
              <circle class="top" cx="55" cy="38" r="8" />
            </svg>
          </div>
        </div>
      </div>
    </Guide>
  );
}
