/**
 * Two paper homes on the mat, a server in the cloud above them, and an optional relay between.
 * The drawing is static; state lives in classes on the root (see peerlink.css), so the hero can drive it
 * with a few lines of script and the Preact demos with a prop:
 *   a-open b-open   the router doors swing open      a-none b-none   no router at all (open internet)
 *   a-strict b-strict   the door carries a bar      link-on   the straight line between the doors
 *   cloud-dim   the long route fades     srv-off   the server goes dark     srv-hide   no server
 *   relay-on   the relay appears       led-a led-b   a device's light is on
 */
import type { ComponentChildren } from 'preact';
import { CLOUD_AB, DOOR, RELAY, RELAY_AB, ROUTES, SERVER, pathD } from './geo';

const MIRROR = 'matrix(-1 0 0 1 400 0)';

function House({ side }: { side: 'A' | 'B' }) {
  const d = DOOR.A; // B is drawn as A, mirrored
  return (
    <g class={`home home-${side}`} transform={side === 'B' ? MIRROR : undefined}>
      <rect class="o f-paper" x={14} y={292} width={136} height={133} />
      <path class="o f-roof" d="M4 298 82 224 160 298Z" />
      <path class="o thin" d="M30 283h104M52 262h60" />
      <rect class="o f-room" x={26} y={316} width={72} height={82} />
      <path class="o thin" d="M26 398h72" />
      {/* a table and the device on it */}
      <path class="o" d="M33 390h58M38 390v8M86 390v8" />
      <rect class="o f-board" x={43} y={369} width={38} height={21} rx={2} />
      <path class="pins" d="M47 372h30M47 387h30" />
      <rect class="f-metal" x={53} y={375} width={11} height={9} />
      <circle class={`led led-${side}`} cx={73} cy={379} r={3.4} />
      {/* the router is the door: a frame, the doorway behind it, a panel that swings */}
      <g class="door">
        <rect class="o f-way" x={d.x} y={d.y} width={d.w} height={d.h} />
        <g class="panel" style={{ transformOrigin: `${d.hinge}px ${d.y}px` }}>
          <rect class="o f-door" x={d.x} y={d.y} width={d.w} height={d.h} />
          <rect class="slot" x={d.x + 9} y={353} width={18} height={4} rx={1} />
          <circle class="dl" cx={d.x + 9} cy={d.y + 8} r={2.2} /><circle class="dl" cx={d.x + 18} cy={d.y + 8} r={2.2} /><circle class="dl" cx={d.x + 27} cy={d.y + 8} r={2.2} />
          <circle class="knob" cx={d.x + 29} cy={390} r={2.6} />
          <rect class="o bar" x={d.x - 5} y={381} width={d.w + 10} height={8} rx={1.5} />
        </g>
        <path class="o ant" d={`M${d.x + 7} ${d.y} ${d.x + 1} ${d.y - 19}M${d.x + 29} ${d.y} ${d.x + 35} ${d.y - 19}`} />
        <circle class="o f-paper ant" cx={d.x + 1} cy={d.y - 21} r={3} /><circle class="o f-paper ant" cx={d.x + 35} cy={d.y - 21} r={3} />
      </g>
    </g>
  );
}

const silhouette = 'M14 425V298H4L82 224 160 298H150V425Z';
const cloud = 'M132 114a20 20 0 0 1 14-30a28 28 0 0 1 50-12a30 30 0 0 1 48 6a24 24 0 0 1 22 30a14 14 0 0 1-6 10H138a14 14 0 0 1-6-4Z';

export default function Scene({ cls = '', label, notes = false, children }: { cls?: string; label: string; notes?: boolean; children?: ComponentChildren }) {
  const s = SERVER, r = RELAY;
  return (
    <svg class={`pl-scene ${cls}`} viewBox="0 0 400 460" role="group" aria-label={label}>
      {/* hard shadows, down and to the right */}
      <g class="sh" transform="translate(6 7)">
        <path d={silhouette} /><path d={silhouette} transform={MIRROR} />
        <g class="srv-part"><rect x={s.x} y={s.y} width={s.w} height={s.h} /><path d={cloud} /></g>
        <rect class="relay-part" x={r.x} y={r.y} width={r.w} height={r.h} />
      </g>
      <House side="A" /><House side="B" />

      {/* routes: the long climb through the server, the relay, and the straight line */}
      <path class="route cloud-route" d={pathD(CLOUD_AB)} />
      <path class="route relay-route" d={pathD(RELAY_AB)} />
      <path class="link" d={pathD(ROUTES.direct)} />
      <path class="trail" data-trail />
      <path class="trail" data-trail2 />

      <g class="srv-part">
        <rect class="o f-bldg" x={s.x} y={s.y} width={s.w} height={s.h} />
        <path class="o" d={`M${s.x + s.w / 2} ${s.y}v-14`} /><circle class="o f-paper" cx={s.x + s.w / 2} cy={s.y - 17} r={3.2} />
        {[0, 1, 2].map((row) => [0, 1, 2].map((col) => (
          <rect class="win" x={s.x + 9 + col * 14} y={s.y + 10 + row * 15} width={10} height={8} style={{ transitionDelay: `${(row * 3 + col) * 60}ms` }} />
        )))}
        <path class="o f-cloud" d={cloud} />
      </g>
      <g class="relay-part">
        <rect class="o f-bldg" x={r.x} y={r.y} width={r.w} height={r.h} rx={3} />
        <rect class="slot2" x={r.x + 8} y={r.y + 12} width={r.w - 16} height={5} rx={1.5} />
        <rect class="slot2" x={r.x + 8} y={r.y + 23} width={r.w - 16} height={5} rx={1.5} />
        <text class="pnote" x={r.x - 12} y={r.y + 26} text-anchor="end">relay</text>
      </g>

      {notes && <g class="pnotes" aria-hidden="true">
        <text class="pnote" x={268} y={44}>a server</text>
        <text class="pnote" x={268} y={66}>far away</text>
        <text class="pnote" x={200} y={452} text-anchor="middle">routers</text>
        <path class="pline" d="M168 440q-14-2-22-12M232 440q14-2 22-12" />
      </g>}
      <circle class="knockr" cx={124} cy={382} r={14} /><circle class="knockr" cx={276} cy={382} r={14} />
      {children}
      <g class="env" data-env transform="translate(62 379)"><rect x={-12} y={-8} width={24} height={16} rx={2} /><path d="M-12 -8 0 1 12 -8" /></g>
      <g class="env" data-env2 transform="translate(338 379)"><rect x={-12} y={-8} width={24} height={16} rx={2} /><path d="M-12 -8 0 1 12 -8" /></g>
    </svg>
  );
}
