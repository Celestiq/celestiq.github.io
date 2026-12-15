/** A guided demo: one orange button at a time. Pressing it runs the step, shows the result, and offers the next step.
 *  The scene (children) stays mounted; steps drive it. The last step can unlock the full controls.
 *  On a phone the scene sits above and the button bar stays at its bottom edge, within thumb reach. */
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';

export interface Step {
  /** Button text. */ press: string;
  /** Runs the step. Resolve when the scene has finished moving. */ run: () => void | Promise<void>;
  /** One or two short sentences shown after it runs. */ result: string;
  /** Optional sentence shown while the step runs, in place of the last result. */ doing?: string;
  /** For steps that wait on the visitor (Approve / Deny): render the choices; call done() when chosen. */
  ask?: (done: (result?: string) => void) => ComponentChildren;
}
interface Props { steps: Step[]; start: string; children: ComponentChildren; full?: { label: string; open: () => void }; onReset?: () => void; }

export default function Guide({ steps, start, children, full, onReset }: Props) {
  const [i, setI] = useState(0);
  const [state, setState] = useState<'ready' | 'busy' | 'ask'>('ready');
  const [say, setSay] = useState(start);
  const bar = useRef<HTMLDivElement>(null);
  const step = steps[i];
  const finish = (result: string) => { setSay(result); setI((n) => n + 1); setState('ready'); requestAnimationFrame(() => bar.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })); };
  const press = async () => {
    setState('busy');
    if (step.doing) setSay(step.doing);
    await step.run();
    if (step.ask) { setSay(step.result); setState('ask'); } else finish(step.result);
  };
  const reset = () => { onReset?.(); setI(0); setState('ready'); setSay(start); };
  return (
    <div class="guide mat">
      <div class="guide-scene">{children}</div>
      <div class="guide-bar" ref={bar}>
        <p class="guide-say" aria-live="polite">{say}</p>
        <div class="guide-go">
          {state === 'ask' ? step.ask!((r) => finish(r ?? step.result))
            : step ? <button type="button" class="btn" disabled={state === 'busy'} onClick={press}>{step.press}</button>
            : <>{full && <button type="button" class="btn" onClick={full.open}>{full.label}</button>}<button type="button" class="btn quiet" onClick={reset}>Start again</button></>}
        </div>
        <ol class="guide-dots" aria-label={`Step ${Math.min(i + 1, steps.length)} of ${steps.length}`}>{steps.map((_, n) => <li key={n} class={n < i ? 'on' : n === i ? 'now' : ''} />)}</ol>
      </div>
    </div>
  );
}
