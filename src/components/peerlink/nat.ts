/**
 * A small, honest NAT model (RFC 4787 terms). It is the only invented part of the demo:
 * frames and routing come from the real Go code, these routers do not.
 *
 * mapping 'eim'  = endpoint-independent: one outside port per inside socket, whoever you talk to.
 * mapping 'apdm' = address-and-port-dependent ("symmetric"): a new outside port per destination.
 * filter  'apdf' = only lets in packets from an ip:port that inside already sent to on that port.
 */
export type NetKind = 'open' | 'home' | 'strict' | 'cgnat';
export const NET_ORDER: NetKind[] = ['open', 'home', 'strict', 'cgnat'];

export interface NetInfo { label: string; short: string; mapping: 'none' | 'eim' | 'apdm'; filter: 'none' | 'apdf'; says: string }
export const NETS: Record<NetKind, NetInfo> = {
  open: { label: 'Open internet', short: 'Open', mapping: 'none', filter: 'none',
    says: 'No router. The device has a public address, and any device can send to it.' },
  home: { label: 'Home router', short: 'Home', mapping: 'eim', filter: 'apdf',
    says: 'Keeps one outside port for each device socket. Lets a packet in only from an address that the device sent to.' },
  strict: { label: 'Strict router', short: 'Strict', mapping: 'apdm', filter: 'apdf',
    says: 'Picks a new outside port for each new address. Lets packets in by the same rule as a home router.' },
  cgnat: { label: 'Mobile carrier', short: 'Mobile', mapping: 'eim', filter: 'apdf',
    says: 'A router at a mobile carrier, shared by many phones. It works like a home router here, as RFC 6888 asks. Some carriers use strict ones.' },
};

export interface Addr { ip: string; port: number }
export const fmt = (a: Addr) => `${a.ip}:${a.port}`;
export const isPrivate = (ip: string) => /^(10\.|192\.168\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip);

export type Proto = 'UDP' | 'TCP';
export interface MapRow { proto: Proto; inside: string; outside: string; towards: string; step: number }
export interface AllowRow { outside: string; from: string; step: number }

export interface Verdict { ok: boolean; reason: string; row?: number }

export class Router {
  maps: MapRow[] = [];
  allow: AllowRow[] = [];
  private next: number;
  constructor(public kind: NetKind, public pubIp: string, firstPort: number) { this.next = firstPort; }

  get info() { return NETS[this.kind]; }

  /** A packet leaves. Returns the source address the outside world sees. */
  out(proto: Proto, inside: Addr, dst: Addr, step: number): { ext: Addr; created: boolean } {
    if (this.kind === 'open') return { ext: inside, created: false };
    const ins = fmt(inside), d = fmt(dst);
    const eim = this.info.mapping === 'eim';
    let row = this.maps.find((m) => m.proto === proto && m.inside === ins && (eim || m.towards === d));
    let created = false;
    if (!row) {
      row = { proto, inside: ins, outside: fmt({ ip: this.pubIp, port: this.next++ }), towards: eim ? 'anyone' : d, step };
      this.maps.push(row);
      created = true;
    }
    if (!this.allow.some((a) => a.outside === row!.outside && a.from === d)) this.allow.push({ outside: row.outside, from: d, step });
    const [ip, port] = row.outside.split(':');
    return { ext: { ip, port: +port }, created };
  }

  /** A packet arrives at the router's public address. */
  in(proto: Proto, port: number, from: Addr): Verdict & { inside?: Addr } {
    if (this.kind === 'open') return { ok: true, reason: 'No router in the way.' };
    const outside = fmt({ ip: this.pubIp, port });
    const m = this.maps.find((r) => r.proto === proto && r.outside === outside);
    if (!m) return { ok: false, reason: `No device inside has used port ${port}. The router drops it.` };
    const f = fmt(from);
    const i = this.allow.findIndex((a) => a.outside === outside && a.from === f);
    if (i < 0) {
      const sentTo = this.allow.filter((a) => a.outside === outside).map((a) => a.from);
      return { ok: false, reason: `Port ${port} has sent only to ${sentTo.join(', ') || 'no address'}. This came from ${f}. The router drops it.` };
    }
    const [ip, p] = m.inside.split(':');
    return { ok: true, reason: `Port ${port} sent to ${f} earlier, so the router lets the answer in.`, row: i, inside: { ip, port: +p } };
  }

  clone(): Router {
    const r = new Router(this.kind, this.pubIp, this.next);
    r.maps = this.maps.map((m) => ({ ...m }));
    r.allow = this.allow.map((a) => ({ ...a }));
    return r;
  }
}

/** coturn: STUN answers and TURN allocations. Permissions are by IP only (RFC 8656). */
export interface Allocation { owner: 'A' | 'B'; client: string; relay: string; perms: string[]; step: number }
export class Turn {
  allocs: Allocation[] = [];
  relayed = 0;
  constructor(public addr: Addr, private nextRelay: number) {}
  allocate(owner: 'A' | 'B', client: Addr, step: number): Addr {
    const relay = { ip: this.addr.ip, port: this.nextRelay++ };
    this.allocs.push({ owner, client: fmt(client), relay: fmt(relay), perms: [], step });
    return relay;
  }
  permit(owner: 'A' | 'B', ip: string) {
    const a = this.allocs.find((x) => x.owner === owner)!;
    if (!a.perms.includes(ip)) a.perms.push(ip);
  }
  byRelay(port: number) { return this.allocs.find((a) => a.relay === fmt({ ip: this.addr.ip, port })); }
  of(owner: 'A' | 'B') { return this.allocs.find((a) => a.owner === owner); }
  clone() {
    const t = new Turn(this.addr, this.nextRelay);
    t.allocs = this.allocs.map((a) => ({ ...a, perms: [...a.perms] }));
    t.relayed = this.relayed;
    return t;
  }
}
