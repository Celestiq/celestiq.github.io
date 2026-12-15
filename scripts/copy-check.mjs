// node scripts/copy-check.mjs <built page dir> [...]   e.g. dist/tethys
// Flags banned words, long sentences and page length. Text inside pre/code/svg is skipped.
import { readFileSync } from 'fs';
const ban = /\b(real|really|never|nobody|no one|exactly|honest(ly)?|plainly|truly|simply|seamless(ly)?|robust|leverage|delve|crucial|pivotal|showcase|testament|underscores?|foster|intricate|powerful|cutting-edge|not (just|only|because|a|an|the)\b[^.]{0,60}\bbut|rather than|instead of)\b|—/gi;
let bad = 0;
for (const dir of process.argv.slice(2)) {
  let s = readFileSync(`${dir}/index.html`, 'utf8').match(/<main[\s\S]*?<\/main>/)[0];
  s = s.replace(/<(script|style|svg|pre|code|template)[\s\S]*?<\/\1>/g, ' ');
  const folded = (s.match(/<details[\s\S]*?<\/details>/g) ?? []).join(' ');
  const strip = (h) => h.replace(/<\/(p|h\d|li|dd|dt|button|summary|label|figcaption|a|div)>/g, '. ').replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&\w+;/g, ' ').replace(/\s+/g, ' ');
  const text = strip(s), words = (t) => t.split(/\s+/).filter((w) => /\w/.test(w)).length;
  const hits = [...text.matchAll(ban)].map((m) => text.slice(Math.max(0, m.index - 30), m.index + 40));
  const long = text.split(/(?<=[.?!])\s/).filter((x) => words(x) > 20);
  console.log(`\n${dir}: ${words(text) - words(strip(folded))} words open, ${words(strip(folded))} folded, "not" x${(text.match(/\bnot\b|n't\b/gi) ?? []).length}`);
  hits.forEach((h) => console.log('  BANNED  …' + h + '…')); long.forEach((l) => console.log('  LONG    ' + l.trim())); bad += hits.length + long.length;
}
process.exit(bad ? 1 : 0);
