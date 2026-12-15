/** The whole rule file, editable. The board follows it as soon as it is valid. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sim } from './sim/engine';
import { validate, checkArgs, DEFAULT_YAML } from './sim/manifest';
import { plain } from './plain';

const ANGLE = /(\n {8}angle: \{type: integer, minimum: \d+, maximum: )(\d+)(\})/;

export default function FileEdit() {
  const [text, setText] = useState(DEFAULT_YAML);
  const [angle, setAngle] = useState(150);
  const area = useRef<HTMLTextAreaElement>(null);
  const { manifest, problems } = useMemo(() => validate(text), [text]);
  useEffect(() => { if (manifest) sim.setManifest(manifest); }, [manifest]);

  const live = manifest ?? sim.s.manifest;
  const max = Number(text.match(ANGLE)?.[2] ?? 180);
  const risky = /required: \[angle\]\n {4}tethys:labels: \[physical\]/.test(text);
  const ttl = Number(text.match(/servo_sweep:[\s\S]*?ttl: (\d+)/)?.[1] ?? 30);
  const edits = [
    { label: max === 180 ? 'Lower the limit to 120°' : 'Put the limit back to 180°', run: () => setText((t) => t.replace(ANGLE, (_m, a, _n, c) => `${a}${max === 180 ? 120 : 180}${c}`)) },
    { label: risky ? 'Make a turn safe again' : 'Mark a turn as risky', run: () => setText((t) => risky ? t.replace('required: [angle]\n    tethys:labels: [physical]\n', 'required: [angle]\n') : t.replace('required: [angle]\n', 'required: [angle]\n    tethys:labels: [physical]\n')) },
    { label: ttl === 30 ? 'Let a sweep wait 5 seconds' : 'Let a sweep wait 30 seconds', run: () => setText((t) => t.replace(/(servo_sweep:[\s\S]*?ttl: )(\d+)/, (_m, a) => `${a}${ttl === 30 ? 5 : 30}`)) },
  ];
  const tried = checkArgs(live, 'servo_set_angle', { angle });
  const asks = live.actions.servo_set_angle?.labels.includes('physical');
  const jump = (line: number) => {
    const el = area.current; if (!el) return;
    const lines = text.split('\n'), from = lines.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    el.focus(); el.setSelectionRange(from, from + (lines[line - 1]?.length ?? 0));
  };

  return (
    <div class="fe">
      <div class="fe-quick" role="group" aria-label="Quick changes">
        {edits.map((e) => <button type="button" class="btn quiet" onClick={e.run}>{e.label}</button>)}
        {text !== DEFAULT_YAML && <button type="button" class="btn text" onClick={() => setText(DEFAULT_YAML)}>Undo my changes</button>}
      </div>
      <textarea ref={area} class="tx-mono fe-area" value={text} spellcheck={false} aria-label="The rule file, tethys.yaml" aria-describedby="fe-status"
        rows={Math.min(text.split('\n').length, 22)} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
      <div id="fe-status" class={`fe-status ${problems.length ? 'bad' : 'good'}`} role="status" aria-live="polite">
        {problems.length ? (
          <>
            <p>The file has {problems.length === 1 ? 'one problem' : `${problems.length} problems`}. The board keeps the last good version.</p>
            <ul>{problems.map((p) => <li><button type="button" class="tx-mono" onClick={() => jump(p.line)}>{plain(p.text)}</button></li>)}</ul>
          </>
        ) : <p>The file is valid. The board follows it now.</p>}
      </div>
      <div class="fe-try">
        <label for="fe-angle">Try a turn to</label>
        <input id="fe-angle" type="number" inputMode="numeric" value={angle} onInput={(e) => setAngle(Number((e.target as HTMLInputElement).value))} />
        <span>°</span>
        <p aria-live="polite">{tried.length ? 'Refused. It is outside the limit.' : asks ? 'Allowed, after your phone says yes.' : 'Allowed. It goes to the board.'}</p>
      </div>
    </div>
  );
}
