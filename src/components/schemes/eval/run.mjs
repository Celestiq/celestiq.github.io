// Headless evaluation of the same search code the page runs.
//   node src/components/schemes/eval/run.mjs [--verbose] [--heldout]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadIndex, run, tokenize, read, Out } from '../engine.ts';
import { situations as tuned } from './situations.ts';
import { heldout } from './heldout.ts';
import { ranking } from './ranking.ts';
const situations = process.argv.includes('--heldout') ? heldout : tuned;

const root = fileURLToPath(new URL('../../../../public/schemes/ix/', import.meta.url));
const meta = JSON.parse(readFileSync(root + 'meta.json', 'utf8'));
const ix = loadIndex(meta, new Uint8Array(readFileSync(root + 'post.bin')));
const verbose = process.argv.includes('--verbose');

// 1. tokenizer parity with the Python build script
const fixture = JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url), 'utf8'));
const bad = fixture.filter(([s, t]) => tokenize(s).join(' ') !== t.join(' '));
console.log(`tokenizer parity: ${fixture.length - bad.length}/${fixture.length}`);
for (const [s] of bad.slice(0, 3)) console.log('  differs on:', s.slice(0, 80));

// 2. situations
let hits = 0, wrongState = 0, prec = 0, rr = 0, scored = 0;
const shards = new Map();
const rec = (d) => {
  const s = Math.floor(d / 64);
  if (!shards.has(s)) shards.set(s, JSON.parse(readFileSync(`${root}d/${String(s).padStart(2, '0')}.json`, 'utf8')));
  const [url, details, benefits, eligibility, documents] = shards.get(s)[d % 64];
  return { url, details, benefits, eligibility, documents };
};
for (const s of situations) {
  const r = run(ix, s.text);
  const names = r.top.map((t) => meta.docs[t.doc][0]);
  const groups = r.top.map((t) => meta.groups[meta.docs[t.doc][1]]);
  for (let d = 0; d < ix.n; d++) {
    const g = meta.groups[meta.docs[d][1]];
    if (r.status[d] === Out.Standing && r.facets.state && g !== 'Central government' && g !== r.facets.state) wrongState++;
  }
  // every reading must build without throwing
  for (const t of r.top) read(ix, t.doc, rec(t.doc), r.facets);
  const ok = s.empty ? r.top.length === 0 && r.empty !== 'none' : names.some((n) => s.expect.test(n));
  if (ok) hits++;
  if (!s.empty) {
    scored++;
    prec += names.filter((n) => s.expect.test(n)).length / 6;
    const first = names.findIndex((n) => s.expect.test(n));
    rr += first >= 0 ? 1 / (first + 1) : 0;
  }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${s.text}`);
  console.log(`      ${r.counts.all} > ${r.counts.afterState} > ${r.counts.afterRules} > ${r.counts.afterNeed} > ${r.counts.shown}   state=${r.facets.state ?? '-'} roles=${r.facets.roles.join(',') || '-'} needs=${r.facets.needs.join(',') || '-'}${r.facets.caste ? ' caste=' + r.facets.caste : ''}${r.facets.income ? ' income=' + r.facets.income : ''}`);
  if (verbose || !ok) {
    for (const q of r.queries) console.log(`      q${q.round} "${q.text}" hits=${q.hits} top=${q.top.toFixed(2)}${q.weak ? ' weak' : ''}`);
    names.forEach((n, i) => console.log(`      ${i + 1}. ${n.slice(0, 90)} [${groups[i]}]`));
    if (r.followUps.length) console.log('      asks:', r.followUps.map((f) => f.question).join(' | '));
  }
}
console.log(`\nhit rate: ${hits}/${situations.length} (${Math.round((hits / situations.length) * 100)} per cent)`);
console.log(`share of top six matching the expected type: ${Math.round((prec / scored) * 100)} per cent; mean reciprocal rank ${(rr / scored).toFixed(2)}`);
console.log(`wrong-state schemes left standing: ${wrongState}`);
// 3. ranking checks: schemes for one crop or the coast stay below general ones unless named
let rankBad = 0;
for (const c of ranking) {
  const top = run(ix, c.text).top.map((t) => meta.docs[t.doc][0]);
  const ok = !top.slice(0, 3).some((n) => c.notTop3.test(n)) && (!c.expect || top.slice(0, 3).some((n) => c.expect.test(n)));
  if (!ok) rankBad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ranking: ${c.text}`);
  if (!ok || verbose) top.slice(0, 3).forEach((n, i) => console.log(`      ${i + 1}. ${n.slice(0, 90)}`));
}
console.log(`ranking checks: ${ranking.length - rankBad}/${ranking.length}`);
if (wrongState || rankBad) process.exit(1);
