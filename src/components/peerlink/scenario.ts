/**
 * Builds the whole connection as a list of steps. Every rendezvous-server frame is encoded by
 * the repo's Go codec and routed by the repo's Go server (via go.ts). Routers and coturn are
 * the model in nat.ts. The order follows the recorded scripts/demo.sh run: device-b starts
 * first and has sent its candidates before device-a even registers.
 */
import { Router, Turn, fmt, isPrivate, NETS, type Addr, type NetKind } from './nat';
import type { Frame, GoApi, RsStats, SendResult } from './go';

export type Dev = 'A' | 'B';
export type End = Dev | 'rs' | 'turn';
export type Lane = 'rs' | 'turn' | 'direct' | 'relay';
export type ConnState = 'IDLE' | 'REGISTERING' | 'REQUESTING' | 'EXCHANGING_CANDIDATES' | 'CONNECTING' | 'CONNECTED' | 'FAILED';

export interface Packet {
  id: number; step: number; slot: number;
  kind: 'rs' | 'stun' | 'check' | 'data';
  from: End; to: End; lane: Lane;
  label: string; title: string;
  src: string; dst: string;
  frame?: Frame; payload?: string;
  drop?: { at: 'natA' | 'natB' | 'net'; reason: string };
  note?: string;
}

export interface Snapshot {
  natA: Router; natB: Router; turn: Turn; stats: RsStats; log: string[];
  state: Record<Dev, ConnState>; cands: Record<Dev, string[]>;
}
export interface Step { title: string; text: string; packets: Packet[]; snap: Snapshot }

export interface Config { netA: NetKind; netB: NetKind; nameA: string; nameB: string; seedA: string; seedB: string; cred: Record<Dev, { ufrag: string; pwd: string }> }

export interface Trace {
  steps: Step[]; outcome: 'direct' | 'relay'; pair: string; ids: Record<Dev, string>;
  /** For messages after connection: the address each side sends to. */
  route: Record<Dev, Addr>; ins: Record<Dev, Addr>; rsBytes: number; nets: Record<Dev, NetKind>;
}

const RS: Addr = { ip: '192.0.2.20', port: 9000 };
const TURN: Addr = { ip: '192.0.2.30', port: 3478 };
const PUB: Record<Dev, string> = { A: '203.0.113.10', B: '198.51.100.20' };
const UDP_PORT: Record<Dev, number> = { A: 57923, B: 54539 };
const TCP_PORT: Record<Dev, number> = { A: 52414, B: 52411 };
// libjuice's priorities for each candidate type, as logged in the recorded run.
const PRIO = { host: 2114977791, srflx: 1678769919, relay: 1048063 };

const other = (d: Dev): Dev => (d === 'A' ? 'B' : 'A');
const natOf = (d: Dev) => (d === 'A' ? 'natA' : 'natB') as 'natA' | 'natB';

function insideIp(d: Dev, k: NetKind) {
  if (k === 'open') return PUB[d];
  if (k === 'cgnat') return d === 'A' ? '100.72.13.5' : '100.88.4.17';
  return d === 'A' ? '192.168.1.20' : '192.168.0.31';
}

export const utf8Hex = (s: string) => [...new TextEncoder().encode(s)].map((b) => b.toString(16).padStart(2, '0')).join('');

export async function build(go: GoApi, cfg: Config): Promise<Trace> {
  const name: Record<Dev, string> = { A: cfg.nameA, B: cfg.nameB };
  const net: Record<Dev, NetKind> = { A: cfg.netA, B: cfg.netB };
  const nat: Record<Dev, Router> = { A: new Router(cfg.netA, PUB.A, 40001), B: new Router(cfg.netB, PUB.B, 61001) };
  const turn = new Turn(TURN, 49152);
  const ins: Record<Dev, Addr> = { A: { ip: insideIp('A', cfg.netA), port: UDP_PORT.A }, B: { ip: insideIp('B', cfg.netB), port: UDP_PORT.B } };
  const tcp: Record<Dev, Addr> = { A: { ip: ins.A.ip, port: TCP_PORT.A }, B: { ip: ins.B.ip, port: TCP_PORT.B } };

  const [idA, idB] = await Promise.all([
    go.call<{ device_id: string }>('identity', { seed: cfg.seedA }),
    go.call<{ device_id: string }>('identity', { seed: cfg.seedB }),
  ]);
  const ids: Record<Dev, string> = { A: idA.device_id, B: idB.device_id };
  let stats = await go.call<RsStats>('reset');

  const steps: Step[] = [];
  const log: string[] = [];
  const state: Record<Dev, ConnState> = { A: 'IDLE', B: 'IDLE' };
  const cands: Record<Dev, string[]> = { A: [], B: [] };
  const known: Record<Dev, { host?: Addr; srflx?: Addr; relay?: Addr }> = { A: {}, B: {} };
  let pid = 0;
  let cur: Packet[] = [];
  const si = () => steps.length;

  const push = (p: Omit<Packet, 'id' | 'step' | 'slot'> & { slot?: number }) => {
    const pk = { ...p, id: pid++, step: si(), slot: p.slot ?? cur.length } as Packet;
    cur.push(pk);
    return pk;
  };
  const commit = (title: string, text: string) => {
    steps.push({
      title, text, packets: cur,
      snap: { natA: nat.A.clone(), natB: nat.B.clone(), turn: turn.clone(), stats: { ...stats }, log: [...log], state: { ...state }, cands: { A: [...cands.A], B: [...cands.B] } },
    });
    cur = [];
  };

  /** One frame over the device's TCP connection, through the real server. */
  const rsSend = async (d: Dev, args: object) => {
    const r = await go.call<SendResult>('send', { device: d, ...args });
    const src = nat[d].out('TCP', tcp[d], RS, si()).ext;
    const sent = push({ kind: 'rs', from: d, to: 'rs', lane: 'rs', label: r.sent.type, title: `${r.sent.type} from ${name[d]}`, src: fmt(src), dst: fmt(RS), frame: r.sent });
    for (const f of r.deliveries) {
      const to = f.to as Dev;
      const ext = nat[to].out('TCP', tcp[to], RS, si()).ext;
      push({ kind: 'rs', from: 'rs', to, lane: 'rs', label: f.type, title: `${f.type} to ${name[to]}, written by the server`, src: fmt(RS), dst: fmt(ext), frame: f });
    }
    log.push(...(r.log ?? []));
    stats = r.stats;
    return { r, sent };
  };

  /** A UDP datagram through the model. */
  const udp = (from: Dev, dst: Addr) => {
    const to = other(from);
    if (isPrivate(dst.ip)) return {
      ext: ins[from], ok: false as const, at: (net[from] === 'open' ? 'net' : natOf(from)),
      reason: `${dst.ip} is a private address. It works only inside ${name[to]}'s own network. From here, it leads nowhere.`,
    };
    const ext = nat[from].out('UDP', ins[from], dst, si()).ext;
    if (dst.ip === TURN.ip) return { ext, ok: true as const, at: 'turn' as const, reason: '' };
    const v = nat[to].in('UDP', dst.port, ext);
    return { ext, ok: v.ok, at: natOf(to), reason: v.reason };
  };

  const candLines = (d: Dev) => {
    const k = known[d], out: string[] = [];
    let n = 1;
    if (k.host) out.push(`a=candidate:${n++} 1 UDP ${PRIO.host} ${k.host.ip} ${k.host.port} typ host`);
    if (k.srflx) out.push(`a=candidate:${n++} 1 UDP ${PRIO.srflx} ${k.srflx.ip} ${k.srflx.port} typ srflx raddr 0.0.0.0 rport 0`);
    if (k.relay) out.push(`a=candidate:${n++} 1 UDP ${PRIO.relay} ${k.relay.ip} ${k.relay.port} typ relay raddr 0.0.0.0 rport 0`);
    return out;
  };

  const powerOn = async (d: Dev) => {
    const ext = nat[d].out('TCP', tcp[d], RS, si()).ext;
    await go.call('dial', { device: d, remote: fmt(ext) }).then((x: any) => log.push(...(x.log ?? [])));
    state[d] = 'REGISTERING';
    await rsSend(d, { type: 'REGISTER', device_id: ids[d], name: name[d] });
  };

  const gather = (d: Dev) => {
    known[d].host = ins[d];
    const ext = nat[d].out('UDP', ins[d], TURN, si()).ext;
    push({ kind: 'stun', from: d, to: 'turn', lane: 'turn', label: 'STUN', title: 'STUN Binding request', src: fmt(ext), dst: fmt(TURN), note: 'The device asks coturn which public address it sees.' });
    push({ kind: 'stun', from: 'turn', to: d, lane: 'turn', label: 'STUN', title: 'STUN Binding response', src: fmt(TURN), dst: fmt(ext), note: `coturn answers: ${fmt(ext)}.` });
    if (net[d] !== 'open') known[d].srflx = ext;
    const relay = turn.allocate(d, ext, si());
    known[d].relay = relay;
    push({ kind: 'stun', from: d, to: 'turn', lane: 'turn', label: 'TURN', title: 'TURN Allocate request', src: fmt(ext), dst: fmt(TURN), note: 'The device asks coturn to keep a relay address for it.' });
    push({ kind: 'stun', from: 'turn', to: d, lane: 'turn', label: 'TURN', title: 'TURN Allocate success', src: fmt(TURN), dst: fmt(ext), note: `coturn keeps ${fmt(relay)} for ${name[d]}.` });
    cands[d] = candLines(d);
    return ext;
  };

  const ce = (d: Dev, request_id: number) =>
    rsSend(d, { type: 'CANDIDATE_EXCHANGE', request_id, ice_ufrag: cfg.cred[d].ufrag, ice_pwd: cfg.cred[d].pwd, candidates: cands[d] });

  commit('Two devices, two networks', `${name.A} sits behind ${NETS[cfg.netA].label.toLowerCase()}, ${name.B} behind ${NETS[cfg.netB].label.toLowerCase()}. They cannot reach each other yet.`);

  // device-b first, exactly as scripts/demo.sh starts it.
  await powerOn('B');
  commit(`${name.B} registers`, `${name.B} opens a TCP connection to the server and sends REGISTER. It holds its device ID and its name. The device ID is a hash of its Ed25519 public key.`);

  const extB = gather('B');
  commit(`${name.B} finds its public address`, net.B === 'open'
    ? `${name.B} already has a public address. It asks coturn to keep a relay address for later.`
    : `coturn tells ${name.B} its public address: ${fmt(extB)}. That address is a row in its router's table. coturn also keeps a relay address for it.`);

  const bce = await ce('B', 0);
  commit(`${name.B} sends its candidates early`, `${name.B} sends CANDIDATE_EXCHANGE with ${cands.B.length} addresses. No device has asked for it yet. The server keeps the list and sends ${bce.r.deliveries.length} frames out.`);

  await powerOn('A');
  commit(`${name.A} registers`, `${name.A} starts, connects to the server and registers. Both devices now keep a connection open to the server.`);

  state.A = 'REQUESTING';
  const cr = await rsSend('A', { type: 'CONNECT_REQUEST', name: name.B });
  const notify = cr.r.deliveries.find((f) => f.type === 'NOTIFY');
  const reqId = +(notify?.fields.find((f) => f.name === 'request_id')?.value ?? 0);
  commit(`${name.A} asks for ${name.B} by name`, notify
    ? `The server finds "${name.B}", gives the request the number ${reqId}, and sends NOTIFY to ${name.B}. The router lets it in, because ${name.B} opened that connection.`
    : `The server did not find "${name.B}". It answered with ${cr.r.deliveries[0]?.type ?? 'no frame'}.`);

  await rsSend('B', { type: 'APPROVE', request_id: reqId });
  state.A = 'EXCHANGING_CANDIDATES'; state.B = 'EXCHANGING_CANDIDATES';
  commit(`${name.B} approves`, `${name.B} answers APPROVE. In this version it approves every request. The server pairs the two devices. ${name.B}'s ${cands.B.length} addresses go to ${name.A}, and ${name.A}'s empty list goes to ${name.B}.`);

  const extA = gather('A');
  commit(`${name.A} finds its public address`, net.A === 'open'
    ? `${name.A} already has a public address. coturn keeps a relay address for it.`
    : `coturn tells ${name.A} its public address: ${fmt(extA)}. coturn also keeps a relay address for it.`);

  await ce('A', 0);
  for (const d of ['A', 'B'] as Dev[]) {
    const peer = known[other(d)];
    for (const a of [peer.host, peer.srflx]) if (a && !isPrivate(a.ip)) turn.permit(d, a.ip);
  }
  state.A = 'CONNECTING'; state.B = 'CONNECTING';
  commit(`${name.A}'s addresses go to ${name.B}`, `${name.A} sends its CANDIDATE_EXCHANGE. The devices are paired, so the server passes it on at once. Now each device knows every address of the other.`);

  // Host pairs: private addresses are meaningless across networks.
  for (const d of ['A', 'B'] as Dev[]) {
    const t = known[other(d)].host!;
    if (!isPrivate(t.ip)) continue;
    const r = udp(d, t);
    push({ kind: 'check', from: d, to: other(d), lane: 'direct', label: 'CHECK', title: `Call to ${other(d) === 'A' ? name.A : name.B}'s local address`, src: fmt(r.ext), dst: fmt(t), drop: { at: r.at as 'natA' | 'natB' | 'net', reason: r.reason } });
  }
  if (cur.length) commit('Trying the private addresses', 'Each device first tries the local address of the other. Those addresses work only inside one home, so these calls fail.');

  // The punch: both sides send to the other's public address at the same moment.
  const target: Record<Dev, Addr> = {
    A: known.B.srflx ?? known.B.host!,
    B: known.A.srflx ?? known.A.host!,
  };
  const valid: Record<Dev, Addr | null> = { A: null, B: null };
  let seen: Record<Dev, Addr | null> = { A: null, B: null };
  const check = (d: Dev, dst: Addr, kind: string) => {
    const r = udp(d, dst);
    const p = push({ kind: 'check', from: d, to: other(d), lane: 'direct', label: 'CHECK', title: `${kind} from ${name[d]}`, src: fmt(r.ext), dst: fmt(dst), note: r.ok ? r.reason : undefined, drop: r.ok ? undefined : { at: r.at as 'natA' | 'natB' | 'net', reason: r.reason } });
    if (!r.ok) return false;
    seen[other(d)] = r.ext;
    // The receiver answers to wherever the request came from.
    const back = udp(other(d), r.ext);
    push({ kind: 'check', from: other(d), to: d, lane: 'direct', label: 'OK', title: `Answer from ${name[other(d)]}`, src: fmt(back.ext), dst: fmt(r.ext), note: back.ok ? back.reason : undefined, drop: back.ok ? undefined : { at: back.at as 'natA' | 'natB' | 'net', reason: back.reason } });
    if (back.ok) valid[d] = dst;
    return back.ok && p;
  };

  for (let round = 1; round <= 2 && !(valid.A && valid.B); round++) {
    for (const d of ['A', 'B'] as Dev[]) {
      if (valid[d]) continue;
      check(d, target[d], round === 1 ? 'Call' : 'Second call');
      // A check that got in tells the receiver a working return address: it checks back at once.
      const o = other(d);
      if (!valid[o] && seen[o]) check(o, seen[o]!, 'Call back');
    }
    const both = valid.A && valid.B;
    commit(round === 1 ? 'Both call at the same time' : 'They try again',
      both
        ? `Each device sends to the public address of the other. ${dropsText(cur)}Each call out writes a row in its own router's table. The next call from the other side matches that row, so it gets in.`
        : round === 1
          ? `Each device sends to the public address of the other. ${dropsText(cur)}`
          : `The same result. ${NETS[net.A].mapping === 'apdm' || NETS[net.B].mapping === 'apdm' ? 'A strict router picks a new outside port for each new address. The other side knows only the old port.' : 'The tables do not match.'}`);
  }

  let outcome: 'direct' | 'relay' = 'direct';
  let pair = '';
  const route: Record<Dev, Addr> = { A: target.A, B: target.B };
  if (valid.A && valid.B) {
    route.A = valid.A; route.B = valid.B;
    const prflx = !cands.A.some((c) => c.includes(`${valid.B!.ip} ${valid.B!.port} `)) || !cands.B.some((c) => c.includes(`${valid.A!.ip} ${valid.A!.port} `));
    pair = `${fmt(valid.B)} ⇄ ${fmt(valid.A)}${prflx ? ' (one side learned an address from the call itself)' : ''}`;
    state.A = 'CONNECTED'; state.B = 'CONNECTED';
    commit('Connected, directly', `Both calls have answers. ${name.A} and ${name.B} talk over ${fmt(valid.B)} and ${fmt(valid.A)}. The server carried ${stats.bytes_in + stats.bytes_out} bytes to set this up. It is not on the path.`);
  } else {
    outcome = 'relay';
    const relayB = known.B.relay!;
    const r = udp('A', relayB);
    const alloc = turn.byRelay(relayB.port)!;
    const permitted = alloc.perms.includes(r.ext.ip);
    push({ kind: 'check', from: 'A', to: 'B', lane: 'relay', label: 'CHECK', title: `Call from ${name.A} to ${name.B}'s relay address`, src: fmt(r.ext), dst: fmt(relayB), note: `coturn accepts it, because ${name.B} allowed ${r.ext.ip}. coturn passes it on to ${name.B}.` });
    const up = nat.B.out('UDP', ins.B, TURN, si());
    const inB = nat.B.in('UDP', up.ext.port, TURN);
    const back = nat.A.in('UDP', r.ext.port, relayB);
    push({ kind: 'check', from: 'B', to: 'A', lane: 'relay', label: 'OK', title: `Answer from ${name.B}, through coturn`, src: fmt(relayB), dst: fmt(r.ext), note: `${inB.ok ? '' : 'Unexpected. '}Router A lets it in, because it sent to ${fmt(relayB)} a moment ago.`, drop: back.ok ? undefined : { at: 'natA', reason: back.reason } });
    route.A = relayB; route.B = r.ext;
    pair = `${fmt(r.ext)} ⇄ ${fmt(relayB)} on coturn`;
    state.A = permitted && back.ok ? 'CONNECTED' : 'FAILED'; state.B = state.A;
    commit('Connected, through the relay', `No direct call got through. ${name.A} sends to ${name.B}'s relay address on coturn, and coturn passes each message on. The path is longer. The PeerLink server is still not on it.`);
  }

  return { steps, outcome, pair, ids, route, ins, nets: net, rsBytes: stats.bytes_in + stats.bytes_out };
}

function dropsText(ps: Packet[]) {
  const d = ps.filter((p) => p.drop);
  if (!d.length) return 'All calls get through. ';
  return `A router drops ${d.length === 1 ? 'one packet' : `${d.length} packets`}. Choose a packet to see why. `;
}

/** Sends a message after connection: modelled UDP through the routers, never through the server. */
export function message(t: Trace, snap: Snapshot, from: Dev, text: string, id: number, names: Record<Dev, string>): { packet: Packet; snap: Snapshot } {
  const nat = { A: snap.natA.clone(), B: snap.natB.clone() };
  const turn = snap.turn.clone();
  const to = other(from);
  const payload = utf8Hex(text);
  const relay = t.outcome === 'relay';
  // Over the relay, A sends to B's relay address; B sends to coturn, which relays it out.
  const dst = relay && from === 'B' ? TURN : t.route[from];
  const ext = nat[from].out('UDP', t.ins[from], dst, -1).ext;
  let drop: Packet['drop'];
  if (!relay) {
    const v = nat[to].in('UDP', dst.port, ext);
    if (!v.ok) drop = { at: natOf(to), reason: v.reason };
  } else turn.relayed += payload.length / 2;
  const packet: Packet = {
    id, step: -1, slot: 0, kind: 'data', from, to, lane: relay ? 'relay' : 'direct', label: 'DATA',
    title: `Message from ${names[from]}`, src: fmt(ext), dst: fmt(dst), payload, drop,
    note: relay ? 'Through the relay on coturn. The PeerLink server does not see it.' : 'Straight across, router to router. The PeerLink server does not see it.',
  };
  return { packet, snap: { ...snap, natA: nat.A, natB: nat.B, turn } };
}

/** The outcome for one pair of networks, from the model alone (used for the matrix). */
export function outcomeOf(a: NetKind, b: NetKind): 'direct' | 'relay' {
  // The same rules as the punch above, without the server: does a check from one side ever
  // arrive at a port the other has already sent from, towards that exact address?
  const nat = { A: new Router(a, PUB.A, 40001), B: new Router(b, PUB.B, 61001) };
  const ins = { A: { ip: insideIp('A', a), port: UDP_PORT.A }, B: { ip: insideIp('B', b), port: UDP_PORT.B } };
  const pub: Record<Dev, Addr> = { A: nat.A.out('UDP', ins.A, TURN, 0).ext, B: nat.B.out('UDP', ins.B, TURN, 0).ext };
  const valid = { A: false, B: false };
  const seen: Record<Dev, Addr | null> = { A: null, B: null };
  const send = (d: Dev, dst: Addr) => {
    const ext = nat[d].out('UDP', ins[d], dst, 0).ext;
    const v = nat[other(d)].in('UDP', dst.port, ext);
    return { ext, ok: v.ok };
  };
  const check = (d: Dev, dst: Addr) => {
    const r = send(d, dst);
    if (!r.ok) return;
    seen[other(d)] = r.ext;
    if (send(other(d), r.ext).ok) valid[d] = true;
  };
  for (let round = 0; round < 2; round++) for (const d of ['A', 'B'] as Dev[]) {
    if (!valid[d]) check(d, pub[other(d)]);
    const o = other(d);
    if (!valid[o] && seen[o]) check(o, seen[o]!);
  }
  return valid.A && valid.B ? 'direct' : 'relay';
}
