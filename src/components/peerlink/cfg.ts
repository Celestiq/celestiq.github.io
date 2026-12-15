/** Fresh device seeds and ICE credentials for one page visit. */
const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const ICE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const ice = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ICE[b % 64]).join('');
export const newCfg = () => ({ seedA: hex(32), seedB: hex(32), cred: { A: { ufrag: ice(4), pwd: ice(22) }, B: { ufrag: ice(4), pwd: ice(22) } } });
export type Cfg = ReturnType<typeof newCfg>;
