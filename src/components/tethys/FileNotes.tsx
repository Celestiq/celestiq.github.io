/** A short excerpt of the rule file on paper. Three values carry pencil marks; each explains itself on a tap. */
import { useState } from 'preact/hooks';

type Key = 'limit' | 'risky' | 'wait';
const LINES: (string | [string, string, Key])[] = [
  'actions:',
  '  servo_set_angle:',
  '    input:',
  '      properties:',
  '        angle:',
  '          minimum: 0',
  ['          maximum: ', '180', 'limit'],
  '  servo_sweep:',
  ['    tethys:labels: ', '[physical]', 'risky'],
  '    tethys:delivery:',
  '      offline: queue',
  ['      ttl: ', '30', 'wait'],
];
const NOTE: Record<Key, { name: string; text: string }> = {
  limit: { name: 'The limit', text: 'The arm may turn from 0° to 180°. Tethys refuses any angle past 180°.' },
  risky: { name: 'The risky label', text: 'A sweep carries the label physical. Requests with this label wait until a person says yes.' },
  wait: { name: 'How long a request can wait', text: 'If the board is offline, Tethys keeps a sweep for 30 seconds. Then it drops the request.' },
};

export default function FileNotes() {
  const [open, setOpen] = useState<Key | null>(null);
  return (
    <div class="fn">
      <div class="fn-paper">
        <p class="fn-name tx-mono">tethys.yaml</p>
        <pre class="tx-mono fn-code" aria-label="An excerpt of tethys.yaml"><code>
          {LINES.map((l) => typeof l === 'string' ? <span class="fn-l">{l}{'\n'}</span> : (
            <span class={`fn-l fn-hit${open === l[2] ? ' on' : ''}`}>{l[0]}<button type="button" class="fn-mark" aria-expanded={open === l[2]} aria-controls="fn-say" onClick={() => setOpen(open === l[2] ? null : l[2])}>{l[1]}<span class="sr-only">: {NOTE[l[2]].name}</span></button>{'\n'}</span>
          ))}
        </code></pre>
      </div>
      <div id="fn-say" class={`fn-say${open ? ' on' : ''}`} aria-live="polite">
        {open ? <><h3>{NOTE[open].name}</h3><p>{NOTE[open].text}</p></> : <p class="note">Tap a circled value.</p>}
      </div>
    </div>
  );
}
