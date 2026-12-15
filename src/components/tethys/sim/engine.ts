/**
 * The simulated desk: one board (desk-2), the Tethys command pipeline, a webhook that
 * holds physical commands for a person, and the decision log. One instance is shared by
 * every island on the page, so the hero board, the playground and the manifest editor
 * all show the same device.
 *
 * The rules, their order and the reason texts follow the real server and board. What is
 * simulated: the board, the network, the clock and the language model.
 */
import { validate, checkArgs, checkValue, DEFAULT_YAML, type Manifest } from './manifest';
import { GENESIS, entryHash, type Entry } from './chain';

export type GateId = 'scope' | 'manifest' | 'pause' | 'hook' | 'person' | 'delivery' | 'board' | 'effect';
export type GateState = 'idle' | 'active' | 'pass' | 'skip' | 'wait' | 'stop' | 'halt' | 'off';
export const GATES: { id: GateId; name: string }[] = [
  { id: 'scope', name: 'Key scope' },
  { id: 'manifest', name: 'Manifest' },
  { id: 'pause', name: 'Not paused' },
  { id: 'hook', name: 'Webhook' },
  { id: 'person', name: 'A person' },
  { id: 'delivery', name: 'Delivery' },
  { id: 'board', name: 'Board checks again' },
  { id: 'effect', name: 'Effect check' },
];

export interface Trace {
  cmd: string | null;
  title: string;
  gates: Record<GateId, { s: GateState; note: string }>;
  /** refused: red. stopped: expired or cancelled, not a refusal. */
  outcome: { kind: 'ok' | 'refused' | 'stopped' | 'waiting' | 'info'; text: string } | null;
}

export interface Cmd {
  id: string; action: string; args: Record<string, number>; labels: string[];
  by: string; status: 'held' | 'queued' | 'accepted' | 'rejected' | 'expired';
  reason: string | null; created: number; ttl: number | null; expires: number | null;
  holdUntil: number | null; inflight: boolean; effect: 'matched' | 'mismatched' | null;
  expected: Record<string, number> | null; effectDue: number | null; rejectedBy: string | null;
}

export interface Call { kind: 'mcp' | 'rest' | 'none'; text: string; reply: string; result?: string }

export interface State {
  now: number;
  speed: number;
  manifest: Manifest;
  manifestNote: string | null;
  online: boolean;
  reported: { servo_angle: number; led: boolean };
  desiredLed: boolean;
  arm: number;
  armTarget: number;
  sweep: { from: number; to: number; start: number; dur: number; cmd: string } | null;
  hookBroken: boolean;
  pauses: { target: string; by: string; at: number }[];
  cmds: Cmd[];
  log: Entry[];
  trace: Trace | null;
  call: Call | null;
  phone: { at: number; text: string }[];
  button: number;
  busy: boolean;
}

export const DEVICE = 'desk-2';
export const AGENT = 'claude';
export const AGENT_SCOPES = ['read', 'run:*', 'set:led'];
export const APPROVER = 'approver';
export const ADMIN = 'admin';
const HOOK = { name: 'approval', labels: ['physical'] };
const HOLD_S = 600;
const BASE = Date.UTC(2026, 10, 27, 14, 2, 0);

export const clock = (t: number) => new Date(BASE + t).toISOString().slice(11, 19);
const iso = (t: number) => new Date(BASE + t).toISOString();

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let seed = 20261127;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function newId(t: number): string {
  let ms = BASE + t, time = '';
  for (let i = 0; i < 10; i++) { time = CROCKFORD[ms % 32] + time; ms = Math.floor(ms / 32); }
  let r = '';
  for (let i = 0; i < 16; i++) r += CROCKFORD[Math.floor(rand() * 32)];
  return `cmd_${time}${r}`;
}
export const shortId = (id: string) => `${id.slice(0, 10)}…${id.slice(-4)}`;

function scopeOk(scopes: string[], word: string, thing?: string) {
  if (thing === undefined) return scopes.includes(word);
  return scopes.some((s) => {
    const [k, p] = s.split(/:(.*)/s);
    if (k !== word || !p) return false;
    return new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(thing);
  });
}

const freshGates = (): Trace['gates'] =>
  Object.fromEntries(GATES.map((g) => [g.id, { s: 'idle' as GateState, note: '' }])) as Trace['gates'];

type Listener = () => void;

export class Sim {
  s: State;
  private listeners = new Set<Listener>();
  private hashing: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTick = 0;
  private visible = new Set<Element>();
  private io: IntersectionObserver | null = null;
  reduced = false;
  /** Display delay between gates, in ms of real time. */
  step = 420;

  constructor() {
    this.s = this.initial();
    this.seed();
  }

  private initial(): State {
    const m = validate(DEFAULT_YAML).manifest!;
    return {
      now: 0, speed: 1, manifest: m, manifestNote: null, online: true,
      reported: { servo_angle: 0, led: false }, desiredLed: false, arm: 0, armTarget: 0, sweep: null,
      hookBroken: false, pauses: [], cmds: [], log: [], trace: null, call: null, phone: [], button: -1e9, busy: false,
    };
  }

  // ---- subscription and clock ------------------------------------------------------

  subscribe(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  emit() { this.version++; this.listeners.forEach((f) => f()); }
  version = 0;

  /** Islands register their root so the clock runs only while one of them is on screen. */
  watch(el: Element) {
    if (typeof window === 'undefined') return () => {};
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.reduced) this.step = 160;
    if (!this.io) {
      this.io = new IntersectionObserver((es) => {
        es.forEach((e) => (e.isIntersecting ? this.visible.add(e.target) : this.visible.delete(e.target)));
        this.run();
      });
      document.addEventListener('visibilitychange', () => this.run());
    }
    this.io.observe(el);
    this.startHashing();
    return () => { this.io?.unobserve(el); this.visible.delete(el); this.run(); };
  }

  private run() {
    const go = this.visible.size > 0 && !document.hidden;
    if (go && !this.timer) { this.lastTick = performance.now(); this.timer = setInterval(() => this.tick(), 50); }
    if (!go && this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  private waitingOffline() { return !this.s.online && this.s.cmds.some((c) => c.status === 'queued'); }

  private tick() {
    const t = performance.now();
    const dt = Math.min(200, t - this.lastTick);
    this.lastTick = t;
    const s = this.s;
    const speed = this.waitingOffline() ? 6 : 1;
    s.speed = speed;
    s.now += dt * speed;
    let changed = speed > 1;

    // The servo: a sweep follows its schedule; a move turns at the SG90's speed.
    if (s.sweep) {
      const k = Math.min(1, (s.now - s.sweep.start) / s.sweep.dur);
      s.arm = this.reduced ? (k >= 1 ? s.sweep.to : s.sweep.from) : s.sweep.from + (s.sweep.to - s.sweep.from) * k;
      changed = true;
      if (k >= 1) {
        s.reported = { ...s.reported, servo_angle: s.sweep.to };
        s.sweep = null;
        s.busy = false;
      }
    } else if (s.arm !== s.armTarget) {
      const d = s.armTarget - s.arm, stepDeg = this.reduced ? Infinity : dt * 0.6;
      s.arm = Math.abs(d) <= stepDeg ? s.armTarget : s.arm + Math.sign(d) * stepDeg;
      changed = true;
    }

    // The tracker: holds that ran out, deadlines that passed, deliveries, effect checks.
    for (const c of s.cmds) {
      if (c.status === 'held' && c.holdUntil !== null && s.now >= c.holdUntil) {
        this.finish(c, 'expired', `expired: no decision within ${HOLD_S / 60} min`);
        this.append('expired', 'tethys', { command: c.id, key: c.by }, { reason: c.reason });
        this.mark(c, 'person', 'halt', 'Nobody decided in 10 minutes. It expired and never ran.', { kind: 'stopped', text: c.reason! });
        changed = true;
      }
      if (c.status === 'queued' && !c.inflight && c.expires !== null && s.now >= c.expires) {
        this.finish(c, 'expired', `expired after ${c.ttl} s; ${DEVICE} stayed offline`);
        this.append('expired', 'tethys', { command: c.id, key: c.by }, { reason: c.reason });
        this.mark(c, 'delivery', 'halt', `The deadline passed with ${DEVICE} offline. It will never run.`, { kind: 'stopped', text: c.reason! });
        changed = true;
      }
      if (c.status === 'queued' && !c.inflight && s.online) { c.inflight = true; void this.deliver(c); changed = true; }
      if (c.status === 'queued' && !c.inflight && !s.online && this.s.trace?.cmd === c.id) {
        const left = Math.max(0, Math.ceil(((c.expires ?? s.now) - s.now) / 1000));
        this.s.trace.gates.delivery = { s: 'wait', note: c.expires === null ? `${DEVICE} is offline. Queued with no deadline.` : `${DEVICE} is offline. Queued for ${left} s more.` };
        this.s.trace.outcome = { kind: 'waiting', text: `Queued until ${clock(c.expires!)}. The clock runs 6 times faster while you wait.` };
      }
      if (c.status === 'accepted' && c.effect === null && c.expected && c.effectDue !== null) {
        const seen = s.reported.servo_angle;
        const ok = Object.entries(c.expected).every(([, v]) => v === seen);
        if (ok || s.now >= c.effectDue) {
          c.effect = ok ? 'matched' : 'mismatched';
          this.append('effect', 'tethys', { command: c.id, key: c.by }, { effect: c.effect, expected: c.expected, seen: { servo_angle: seen } });
          this.mark(c, 'effect', ok ? 'pass' : 'stop', ok ? `Reported servo_angle ${seen}, as expected.` : `Expected ${JSON.stringify(c.expected)}, the board reports ${seen}.`,
            ok ? { kind: 'ok', text: `Done. The board reports servo_angle ${seen}, which is what ${c.action} should produce (reported by the board, not measured).` } : { kind: 'refused', text: 'effect: mismatched. The board did not report the expected value in time.' });
          this.phoneNote(`${c.action} on ${DEVICE}: effect ${c.effect}`);
          changed = true;
        }
      }
    }
    // Settings: the desired LED reaches the board once it is online.
    if (s.online && s.reported.led !== s.desiredLed) {
      s.reported = { ...s.reported, led: s.desiredLed };
      if (s.trace?.title.startsWith('Turn the LED') && s.trace.gates.delivery.s === 'wait') {
        s.trace.gates.delivery = { s: 'pass', note: 'Back online: the board received its desired state.' };
        s.trace.gates.board = { s: 'pass', note: 'led is true or false: allowed.' };
        s.trace.gates.effect = { s: 'pass', note: `Reported led ${s.desiredLed} equals desired.` };
        s.trace.outcome = { kind: 'ok', text: `The LED is ${s.desiredLed ? 'on' : 'off'}. Reported equals desired.` };
      }
      changed = true;
    }
    if (changed) this.emit();
    else if (Math.floor(s.now / 1000) !== Math.floor((s.now - dt) / 1000)) this.emit();
  }

  // ---- log ---------------------------------------------------------------------------

  private pending: Entry[] = [];
  private seqNo = 0;
  private append(kind: string, actor: string, about: { command?: string; key?: string }, detail: Record<string, unknown>) {
    const clean = Object.fromEntries(Object.entries(detail).filter(([, v]) => v !== null && v !== undefined));
    const e: Entry = {
      seq: ++this.seqNo, at: iso(this.s.now), command: about.command ?? null, device: DEVICE,
      key: about.key ?? null, kind, actor, detail: canonicalDetail(clean), prev_hash: '', hash: '',
    };
    this.s.log = [...this.s.log, e];
    this.pending.push(e);
    if (typeof window !== 'undefined') this.startHashing();
  }

  private startHashing() {
    if (typeof crypto === 'undefined' || !crypto.subtle) return;
    const todo = this.pending.splice(0);
    if (!todo.length) return;
    this.hashing = this.hashing.then(async () => {
      for (const e of todo) {
        const i = this.s.log.findIndex((x) => x === e);
        const before = i > 0 ? this.s.log[i - 1] : this.s.log.filter((x) => x.seq < e.seq).at(-1);
        e.prev_hash = before ? before.hash : GENESIS;
        e.hash = (await entryHash(e.prev_hash, e)) ?? '';
      }
      this.s.log = [...this.s.log];
      this.emit();
    });
  }

  /** The visitor rewrites history. The stored hash stays as it was written. */
  private originals = new Map<number, Entry>();
  tamper(seq: number, detail: string) {
    const e = this.s.log.find((x) => x.seq === seq);
    if (!e || e.detail === detail) return;
    if (!this.originals.has(seq)) this.originals.set(seq, e);
    this.s.log = this.s.log.map((x) => (x.seq === seq ? { ...x, detail } : x));
    this.emit();
  }
  remove(seq: number) {
    const e = this.s.log.find((x) => x.seq === seq);
    if (!e) return;
    if (!this.originals.has(seq)) this.originals.set(seq, e);
    this.s.log = this.s.log.filter((x) => x.seq !== seq);
    this.emit();
  }
  edited(seq: number) { return this.originals.has(seq); }
  get tampered() { return this.originals.size > 0; }
  restore() {
    const byId = new Map(this.s.log.map((e) => [e.seq, e]));
    this.originals.forEach((e, seq) => byId.set(seq, e));
    this.s.log = [...byId.values()].sort((a, b) => a.seq - b.seq);
    this.originals.clear();
    this.emit();
  }

  // ---- helpers -----------------------------------------------------------------------

  private trace(cmd: string | null, title: string): Trace {
    const t: Trace = { cmd, title, gates: freshGates(), outcome: null };
    this.s.trace = t;
    return t;
  }
  private mark(c: Cmd | null, gate: GateId, st: GateState, note: string, outcome?: Trace['outcome']) {
    const t = this.s.trace;
    if (!t || (c && t.cmd !== c.id)) return;
    t.gates[gate] = { s: st, note };
    if (outcome !== undefined) t.outcome = outcome;
  }
  private finish(c: Cmd, status: Cmd['status'], reason: string | null) { c.status = status; c.reason = reason; }
  private phoneNote(text: string) { this.s.phone = [{ at: this.s.now, text }, ...this.s.phone].slice(0, 6); }
  private sleep() { return new Promise((r) => setTimeout(r, typeof window === 'undefined' ? 0 : this.step)); }
  private async gate(t: Trace, g: GateId, st: GateState, note: string, instant: boolean) {
    if (this.s.trace !== t) return;
    t.gates[g] = { s: 'active', note: '' };
    this.emit();
    if (!instant) await this.sleep();
    if (this.s.trace === t) t.gates[g] = { s: st, note };
    this.emit();
  }
  private offRest(t: Trace, from: GateId) {
    const i = GATES.findIndex((g) => g.id === from);
    GATES.slice(i + 1).forEach((g) => { if (t.gates[g.id].s === 'idle') t.gates[g.id] = { s: 'off', note: '' }; });
  }
  pausedFor(key: string): string | null {
    for (const target of ['all', `device:${DEVICE}`, `key:${key}`]) {
      const p = this.s.pauses.find((x) => x.target === target);
      if (p) return `${target === 'all' ? 'everything is' : target.startsWith('key:') ? `${key} is` : `${DEVICE} is`} paused (by ${p.by} at ${clock(p.at)} UTC)`;
    }
    return null;
  }
  private refused(key: string, error: string, reason: string, extra: Record<string, unknown> = {}) {
    this.append('refused', key, { key, command: extra.command as string | undefined }, { error, reason, ...extra, command: undefined });
  }

  // ---- what the agent can do -----------------------------------------------------------

  async sendCommand(action: string, args: Record<string, number>, instant = false) {
    const s = this.s;
    const t = this.trace(null, `${action}(${JSON.stringify(args)})`);
    const m = s.manifest;
    if (!scopeOk(AGENT_SCOPES, 'run', action)) {
      const reason = `${AGENT} may not run ${action} on ${DEVICE}`;
      this.refused(AGENT, 'forbidden', reason, { scope: `run:${action}` });
      await this.gate(t, 'scope', 'stop', reason, instant); this.offRest(t, 'scope');
      t.outcome = { kind: 'refused', text: `403 forbidden: ${reason}` }; this.emit(); return;
    }
    await this.gate(t, 'scope', 'pass', `run:* covers ${action}.`, instant);
    const reasons = checkArgs(m, action, args);
    if (reasons.length) {
      const reason = reasons.join('; ');
      this.refused(AGENT, 'bad_command', reason, { action });
      await this.gate(t, 'manifest', 'stop', reason, instant); this.offRest(t, 'manifest');
      t.outcome = { kind: 'refused', text: `400 bad_command: ${reason}. Nothing was sent.` }; this.emit(); return;
    }
    const spec = m.actions[action];
    if (spec.delivery.offline === 'reject' && !s.online) {
      const reason = `the device is offline, and ${action} isn't held for it (offline: reject); nothing was stored`;
      this.refused(AGENT, 'device_offline', reason, { action });
      await this.gate(t, 'manifest', 'stop', reason, instant); this.offRest(t, 'manifest');
      t.outcome = { kind: 'refused', text: `409 device_offline: ${reason}` }; this.emit(); return;
    }
    await this.gate(t, 'manifest', 'pass', `Arguments fit ${action}'s declared ranges.`, instant);
    const stop = this.pausedFor(AGENT);
    if (stop) {
      this.refused(AGENT, 'paused', stop, { action });
      await this.gate(t, 'pause', 'stop', stop, instant); this.offRest(t, 'pause');
      t.outcome = { kind: 'refused', text: `409 paused: ${stop}. No webhook was asked.` }; this.emit(); return;
    }
    await this.gate(t, 'pause', 'pass', 'Nothing is paused.', instant);

    const c: Cmd = {
      id: newId(s.now), action, args, labels: [...spec.labels], by: AGENT, status: 'queued', reason: null, created: s.now,
      ttl: spec.delivery.ttl ?? null, expires: null, holdUntil: null, inflight: false, effect: null, expected: null, effectDue: null, rejectedBy: null,
    };
    t.cmd = c.id;
    this.append('request', AGENT, { command: c.id, key: AGENT }, { action, args, ttl_s: c.ttl, labels: c.labels.length ? c.labels : null });
    const asked = c.labels.some((l) => HOOK.labels.includes(l));
    let answer: 'allow' | 'hold' | 'deny' = 'allow', reason: string | null = null;
    if (asked) {
      if (s.hookBroken) {
        reason = `${HOOK.name} couldn't be reached (connection refused)`;
        answer = 'deny';
        this.append('hook_answer', `hook:${HOOK.name}`, { command: c.id, key: AGENT }, { answer, reason, failure: "couldn't be reached (connection refused)" });
      } else {
        answer = 'hold';
        reason = 'waiting for a person to approve on the phone';
        this.append('hook_answer', `hook:${HOOK.name}`, { command: c.id, key: AGENT }, { answer, reason, hold_s: HOLD_S });
      }
      this.append('decision', 'tethys', { command: c.id, key: AGENT }, { answer, reason, hold_s: answer === 'hold' ? HOLD_S : null, hooks: [HOOK.name] });
    }
    s.cmds = [...s.cmds, c];
    if (answer === 'deny') {
      c.status = 'rejected'; c.reason = reason; c.rejectedBy = 'hook';
      this.append('rejected', 'tethys', { command: c.id, key: AGENT }, { reason, by: 'hook' });
      await this.gate(t, 'hook', 'stop', `${reason}. A webhook that fails counts as deny.`, instant); this.offRest(t, 'hook');
      t.outcome = { kind: 'refused', text: `Rejected by the webhook before anything was sent: ${reason}. It fails closed.` };
      this.phoneNote(`${action} rejected: ${reason}`);
      this.emit(); return;
    }
    if (answer === 'hold') {
      c.status = 'held'; c.reason = reason; c.holdUntil = s.now + HOLD_S * 1000;
      this.append('held', 'tethys', { command: c.id, key: AGENT }, { hold_until: iso(c.holdUntil), reason });
      await this.gate(t, 'hook', 'pass', `${HOOK.name} listens for [physical]. It answered hold.`, instant);
      await this.gate(t, 'person', 'wait', 'Waiting on the phone. Nothing has been sent.', instant);
      t.outcome = { kind: 'waiting', text: `Held: ${reason}. Decide on the phone before ${clock(c.holdUntil)}, or it expires and never runs.` };
      this.emit(); return;
    }
    c.expires = c.ttl === null ? null : s.now + c.ttl * 1000;
    this.append('queued', 'tethys', { command: c.id, key: AGENT }, { expires_at: c.expires === null ? null : iso(c.expires) });
    await this.gate(t, 'hook', 'skip', spec.labels.length ? `No webhook listens for [${spec.labels.join(', ')}].` : `${action} has no labels, so no webhook is asked.`, instant);
    await this.gate(t, 'person', 'skip', 'No hold, so nobody is asked.', instant);
    if (!s.online) {
      t.gates.delivery = { s: 'wait', note: `${DEVICE} is offline. Queued for ${c.ttl} s.` };
      t.outcome = { kind: 'waiting', text: `Queued until ${clock(c.expires!)}.` };
    }
    this.emit();
  }

  private async deliver(c: Cmd) {
    const s = this.s;
    const t = s.trace?.cmd === c.id ? s.trace : null;
    if (t) await this.gate(t, 'delivery', 'pass', `Sent to ${DEVICE} over mutual TLS. Deadline ${c.expires === null ? 'none' : clock(c.expires)}.`, false);
    else await this.sleep();
    if (c.status !== 'queued') return;
    if (!s.online) { c.inflight = false; return; }
    // The board's own check: arguments against its compiled manifest, deadline, busy.
    let reason: string | null = checkArgs(s.manifest, c.action, c.args).join('; ') || null;
    if (!reason && c.expires !== null && s.now > c.expires) reason = `expired: arrived ${Math.round((s.now - c.expires) / 1000)} s after its deadline`;
    if (!reason && s.busy) reason = 'busy: a sweep is running';
    if (t) await this.gate(t, 'board', reason ? 'stop' : 'pass', reason ?? 'Arguments, deadline and busy state check out on the board.', false);
    if (reason) {
      c.status = 'rejected'; c.reason = reason; c.rejectedBy = 'board'; c.inflight = false;
      this.append('board_reply', 'board', { command: c.id, key: c.by }, { status: 'rejected', reason });
      if (t) { this.offRest(t, 'board'); t.outcome = { kind: 'refused', text: `Rejected by the board: ${reason}. Nothing moved.` }; }
      this.phoneNote(`${c.action} rejected by the board: ${reason}`);
      this.emit(); return;
    }
    c.status = 'accepted'; c.inflight = false;
    this.append('board_reply', 'board', { command: c.id, key: c.by }, { status: 'accepted' });
    const spec = s.manifest.actions[c.action];
    if (c.action === 'servo_sweep') {
      const dur = (c.args.seconds ?? 2) * 1000;
      s.sweep = { from: c.args.from, to: c.args.to, start: s.now, dur, cmd: c.id };
      s.arm = c.args.from; s.armTarget = c.args.to; s.busy = true;
    } else if (c.action === 'servo_set_angle') {
      s.armTarget = Math.max(0, Math.min(180, c.args.angle));
      // The board reports the angle it commanded (not measured), then replies.
      s.reported = { ...s.reported, servo_angle: c.args.angle };
    }
    if (spec?.expect) {
      c.expected = Object.fromEntries(Object.entries(spec.expect.values).map(([p, v]) => [p, v.arg ? c.args[v.arg] : (v.value as number)]));
      c.effectDue = s.now + spec.expect.within * 1000;
      if (t) { t.gates.effect = { s: 'wait', note: `Waiting up to ${spec.expect.within} s for servo_angle ${Object.values(c.expected)[0]}.` }; t.outcome = { kind: 'info', text: `Accepted. The board is moving the servo.` }; }
    } else if (t) {
      t.gates.effect = { s: 'skip', note: 'This action declares no expected effect.' };
      t.outcome = { kind: 'ok', text: 'Accepted by the board.' };
    }
    this.phoneNote(`${c.action} accepted by ${DEVICE}`);
    this.emit();
  }

  async setLed(on: boolean, instant = false) {
    const s = this.s;
    const t = this.trace(null, `Turn the LED ${on ? 'on' : 'off'}`);
    if (!scopeOk(AGENT_SCOPES, 'set', 'led')) return;
    await this.gate(t, 'scope', 'pass', 'set:led allows this setting.', instant);
    const prop = s.manifest.properties.led;
    const bad = !prop ? ['led: not a property of this device'] : prop.readOnly ? ['led: is reported only, not settable'] : checkValue('led', prop, on);
    if (bad.length) {
      await this.gate(t, 'manifest', 'stop', bad.join('; '), instant); this.offRest(t, 'manifest');
      t.outcome = { kind: 'refused', text: `400 bad_setting: ${bad.join('; ')}` }; this.emit(); return;
    }
    await this.gate(t, 'manifest', 'pass', 'led is a settable true or false.', instant);
    const stop = this.pausedFor(AGENT);
    if (stop) {
      this.refused(AGENT, 'paused', stop, { changes: { led: on } });
      await this.gate(t, 'pause', 'stop', stop, instant); this.offRest(t, 'pause');
      t.outcome = { kind: 'refused', text: `409 paused: ${stop}` }; this.emit(); return;
    }
    await this.gate(t, 'pause', 'pass', 'Nothing is paused.', instant);
    this.append('setting_change', AGENT, { key: AGENT }, { changes: { led: on } });
    s.desiredLed = on;
    await this.gate(t, 'hook', 'skip', 'Settings changes are not sent to webhooks.', instant);
    await this.gate(t, 'person', 'skip', 'No hold for settings.', instant);
    if (!s.online) {
      await this.gate(t, 'delivery', 'wait', `${DEVICE} is offline. The desired state waits for it, with no deadline.`, instant);
      t.outcome = { kind: 'waiting', text: 'Stored as desired state. The board gets it when it reconnects.' };
      this.emit(); return;
    }
    await this.gate(t, 'delivery', 'pass', 'Sent as desired state within about a second.', instant);
    await this.gate(t, 'board', 'pass', 'led is true or false: allowed.', instant);
    await this.gate(t, 'effect', 'pass', `Reported led ${on} equals desired.`, instant);
    t.outcome = { kind: 'ok', text: `The LED is ${on ? 'on' : 'off'}. Reported equals desired.` };
    this.emit();
  }

  /** A forbidden call: one gate, one reason, one log row. */
  async forbidden(title: string, error: 'forbidden' | 'own_command', reason: string, extra: Record<string, unknown> = {}) {
    const t = this.trace(null, title);
    this.refused(AGENT, error, reason, extra);
    await this.gate(t, 'scope', 'stop', reason, false);
    this.offRest(t, 'scope');
    t.outcome = { kind: 'refused', text: `403 ${error}: ${reason}` };
    this.emit();
  }

  latestOwn(): Cmd | undefined { return [...this.s.cmds].reverse().find((c) => c.by === AGENT); }

  async pauseMe() {
    const t = this.trace(null, 'pause_me()');
    const already = this.s.pauses.some((p) => p.target === `key:${AGENT}`);
    await this.gate(t, 'scope', 'pass', 'Every key may pause itself. No scope needed.', false);
    this.offRest(t, 'scope');
    if (already) { t.outcome = { kind: 'info', text: `${AGENT} is already paused.` }; this.emit(); return; }
    const n = this.applyPause(`key:${AGENT}`, AGENT);
    t.outcome = { kind: 'info', text: `Paused ${AGENT}. ${n ? `${n} waiting command${n > 1 ? 's' : ''} expired and won't run.` : 'Nothing of mine was waiting.'} Only a key with the unpause scope can lift it.` };
    this.emit();
  }

  private applyPause(target: string, by: string): number {
    const s = this.s;
    s.pauses = [...s.pauses, { target, by, at: s.now }];
    this.append('pause', by, { key: by }, { target: target.startsWith('device:') ? `device:${DEVICE}` : target });
    const what = target === 'all' ? 'everything' : target.startsWith('key:') ? target.slice(4) : DEVICE;
    let n = 0;
    for (const c of s.cmds) {
      const hit = target === 'all' || (target.startsWith('key:') ? c.by === target.slice(4) : true);
      if (hit && (c.status === 'held' || c.status === 'queued') && !c.inflight) {
        n++;
        this.finish(c, 'expired', `paused: ${what} was paused by ${by}; this command won't run`);
        this.append('expired', 'tethys', { command: c.id, key: c.by }, { reason: c.reason });
        this.mark(c, c.holdUntil !== null && c.expires === null ? 'person' : 'delivery', 'halt', c.reason!, { kind: 'stopped', text: c.reason! });
      }
    }
    return n;
  }

  // ---- what the person can do --------------------------------------------------------

  async resolve(id: string, answer: 'approve' | 'reject') {
    const s = this.s;
    const c = s.cmds.find((x) => x.id === id);
    if (!c || c.status !== 'held') return;
    s.trace = s.trace?.cmd === id ? s.trace : (() => {
      const t = this.trace(id, `${c.action}(${JSON.stringify(c.args)})`);
      (['scope', 'manifest', 'pause', 'hook'] as GateId[]).forEach((g) => (t.gates[g] = { s: 'pass', note: 'Passed when it was sent.' }));
      return t;
    })();
    const t = s.trace!;
    this.append('resolved', APPROVER, { command: id, key: c.by }, { answer, reason: 'on the phone' });
    if (answer === 'reject') {
      this.finish(c, 'rejected', `rejected by ${APPROVER}: on the phone`); c.rejectedBy = 'resolver';
      this.append('rejected', 'tethys', { command: id, key: c.by }, { reason: c.reason, by: 'resolver' });
      await this.gate(t, 'person', 'stop', `Denied on the phone by ${APPROVER}.`, false); this.offRest(t, 'person');
      t.outcome = { kind: 'refused', text: `${c.reason}. Nothing ran.` };
      this.phoneNote(`You denied ${c.action}`);
      this.emit(); return;
    }
    // Approve runs the fixed checks again: the sender's scope, the manifest, pause, offline rule.
    const problem = !scopeOk(AGENT_SCOPES, 'run', c.action) ? `${c.by} may no longer run ${c.action}`
      : checkArgs(s.manifest, c.action, c.args).join('; ') || this.pausedFor(c.by);
    if (problem) {
      this.finish(c, 'rejected', `approved by ${APPROVER}, but ${problem}`); c.rejectedBy = 'tethys';
      this.append('rejected', 'tethys', { command: id, key: c.by }, { reason: c.reason, by: 'tethys' });
      await this.gate(t, 'person', 'stop', c.reason!, false); this.offRest(t, 'person');
      t.outcome = { kind: 'refused', text: `${c.reason}. The checks run again on release, so a later manifest or pause still wins.` };
      this.emit(); return;
    }
    c.status = 'queued'; c.reason = null;
    c.expires = c.ttl === null ? null : s.now + c.ttl * 1000;
    this.append('released', 'tethys', { command: id, key: c.by }, { expires_at: c.expires === null ? null : iso(c.expires) });
    this.phoneNote(`You approved ${c.action}`);
    await this.gate(t, 'person', 'pass', `Approved by ${APPROVER} at ${clock(s.now)}. The fixed checks ran again.`, false);
    if (!s.online) {
      t.gates.delivery = { s: 'wait', note: `${DEVICE} is offline. Queued for ${c.ttl} s.` };
      t.outcome = { kind: 'waiting', text: `Released. Its ${c.ttl} s delivery deadline starts now.` };
    }
    this.emit();
  }

  liftAgentPause() {
    this.s.pauses = this.s.pauses.filter((p) => p.target !== `key:${AGENT}`);
    this.append('unpause', ADMIN, { key: ADMIN }, { target: `key:${AGENT}` });
    this.phoneNote(`You lifted ${AGENT}'s pause`);
    this.emit();
  }

  // ---- switches ----------------------------------------------------------------------

  setOnline(on: boolean) { this.s.online = on; this.emit(); }
  setHookBroken(b: boolean) { this.s.hookBroken = b; this.emit(); }
  setDevicePaused(on: boolean) {
    const target = `device:${DEVICE}`;
    if (on && !this.s.pauses.some((p) => p.target === target)) {
      const n = this.applyPause(target, ADMIN);
      if (n) this.phoneNote(`Pausing ${DEVICE} expired ${n} command${n > 1 ? 's' : ''}`);
    } else if (!on && this.s.pauses.some((p) => p.target === target)) {
      this.s.pauses = this.s.pauses.filter((p) => p.target !== target);
      this.append('unpause', ADMIN, { key: ADMIN }, { target });
    }
    this.emit();
  }
  press() { this.s.button = this.s.now; this.phoneNote(`event button_pressed from ${DEVICE}`); this.emit(); }

  setManifest(m: Manifest) {
    this.s.manifest = m;
    const max = m.actions.servo_set_angle?.input.properties.angle?.maximum;
    this.s.manifestNote = max !== undefined && max > 180 ? `The SG90 on this desk turns 0 to 180. Tethys can't know that: the manifest is your promise about the hardware. Above 180 the arm stops at its end, and the board still reports the angle it commanded, so the effect check would match. "Reported" is not "measured".` : null;
    this.emit();
  }

  reset() {
    seed = 20261127;
    this.originals.clear();
    this.seqNo = 0;
    this.pending = [];
    const keepManifest = this.s.manifest;
    this.s = this.initial();
    this.s.manifest = keepManifest;
    this.seed();
    this.startHashing();
    this.emit();
  }

  /** The default state: one finished move, and a sweep held for the visitor's decision. */
  private seed() {
    const s = this.s;
    s.now = 3200;
    const c: Cmd = {
      id: newId(s.now), action: 'servo_set_angle', args: { angle: 45 }, labels: [], by: AGENT, status: 'accepted', reason: null, created: s.now,
      ttl: 30, expires: s.now + 30000, holdUntil: null, inflight: false, effect: 'matched', expected: { servo_angle: 45 }, effectDue: null, rejectedBy: null,
    };
    s.cmds.push(c);
    this.append('request', AGENT, { command: c.id, key: AGENT }, { action: c.action, args: c.args, ttl_s: 30 });
    this.append('queued', 'tethys', { command: c.id, key: AGENT }, { expires_at: iso(c.expires!) });
    s.now += 412;
    this.append('board_reply', 'board', { command: c.id, key: AGENT }, { status: 'accepted' });
    s.now += 96;
    this.append('effect', 'tethys', { command: c.id, key: AGENT }, { effect: 'matched', expected: { servo_angle: 45 }, seen: { servo_angle: 45 } });
    s.reported.servo_angle = 45; s.arm = 45; s.armTarget = 45;
    s.now = 21480;
    const sw: Cmd = {
      id: newId(s.now), action: 'servo_sweep', args: { from: 0, to: 180 }, labels: ['physical'], by: AGENT, status: 'held',
      reason: 'waiting for a person to approve on the phone', created: s.now, ttl: 30, expires: null, holdUntil: s.now + HOLD_S * 1000,
      inflight: false, effect: null, expected: null, effectDue: null, rejectedBy: null,
    };
    s.cmds.push(sw);
    this.append('request', AGENT, { command: sw.id, key: AGENT }, { action: sw.action, args: sw.args, ttl_s: 30, labels: ['physical'] });
    s.now += 38;
    this.append('hook_answer', `hook:${HOOK.name}`, { command: sw.id, key: AGENT }, { answer: 'hold', reason: sw.reason, hold_s: HOLD_S });
    this.append('decision', 'tethys', { command: sw.id, key: AGENT }, { answer: 'hold', reason: sw.reason, hold_s: HOLD_S, hooks: [HOOK.name] });
    this.append('held', 'tethys', { command: sw.id, key: AGENT }, { hold_until: iso(sw.holdUntil!), reason: sw.reason });
    const t = this.trace(sw.id, 'servo_sweep({"from":0,"to":180})');
    t.gates.scope = { s: 'pass', note: 'run:* covers servo_sweep.' };
    t.gates.manifest = { s: 'pass', note: "Arguments fit servo_sweep's declared ranges." };
    t.gates.pause = { s: 'pass', note: 'Nothing is paused.' };
    t.gates.hook = { s: 'pass', note: `${HOOK.name} listens for [physical]. It answered hold.` };
    t.gates.person = { s: 'wait', note: 'Waiting on the phone. Nothing has been sent.' };
    t.outcome = { kind: 'waiting', text: `Held: ${sw.reason}. Decide on the phone before ${clock(sw.holdUntil!)}, or it expires and never runs.` };
    s.now += 20000;
    s.call = {
      kind: 'mcp',
      text: callText('send_command', { device: DEVICE, action: 'servo_sweep', args: { from: 0, to: 180 } }),
      reply: "It's waiting for approval. The approval webhook held it for a person, and I can't approve it myself.",
    };
    s.phone = [{ at: 3708, text: 'servo_set_angle accepted by desk-2' }];
  }
}

export function canonicalDetail(o: Record<string, unknown>): string {
  const c = (v: unknown): string => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return `[${v.map(c).join(',')}]`;
    const r = v as Record<string, unknown>;
    return `{${Object.keys(r).sort().map((k) => `${JSON.stringify(k)}:${c(r[k])}`).join(',')}}`;
  };
  return c(o);
}

export function callText(tool: string, args: Record<string, unknown>): string {
  const body = Object.entries(args).map(([k, v]) => `  "${k}": ${JSON.stringify(v).replace(/,/g, ', ').replace(/:/g, ': ')}`).join(',\n');
  return `tethys.${tool}({\n${body}\n})`;
}

export const sim = new Sim();
