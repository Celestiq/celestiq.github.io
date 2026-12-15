/**
 * The browser stand-in for the agent's retrieval loop. Pure functions, no DOM, so the
 * same code runs on the page and in the headless evaluation.
 *
 * The real agent embeds ~26,000 chunks with OpenAI and searches FAISS, and a language
 * model writes the answer. Here: deterministic facet extraction, BM25F keyword search over
 * a prebuilt index of the same 3,148 records, and rule-based rewording of the record text.
 */

/* ------------------------------------------------------------------ index */

export interface Meta {
  v: number; source: string; n: number; groups: string[]; states: string[]; occ: string[]; members: string[];
  docs: DocRow[]; vocab: string;
}
/** name, group, womenOnly, casteMask, disabilityOnly, ageMin, ageMax, incomeMax, bpl, orgOnly, groupsMentioned, groupsRequired, benefitMax, ministry, slug, members, level */
export type DocRow = [string, number, number, number, number, number, number, number, number, number, number, number, number, string, string, number, number];

export interface Index {
  meta: Meta;
  n: number;
  terms: Map<string, number>;
  offsets: Int32Array;
  df: Int32Array;
  post: Uint8Array;
  central: number;
}

export function loadIndex(meta: Meta, post: Uint8Array): Index {
  const vocab = meta.vocab.split('\n');
  const terms = new Map<string, number>();
  const offsets = new Int32Array(vocab.length);
  const df = new Int32Array(vocab.length);
  let p = 0;
  for (let t = 0; t < vocab.length; t++) {
    terms.set(vocab[t], t);
    let n = 0, shift = 0, b = 0;
    do { b = post[p++]; n |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
    offsets[t] = p;
    df[t] = n;
    for (let i = 0; i < n; i++) { while (post[p++] & 0x80); p++; }
  }
  return { meta, n: meta.n, terms, offsets, df, post, central: meta.groups.indexOf('Central government') };
}

/* --------------------------------------------------------------- tokenizer */
// Mirrors tokenize() in web_index/build_index.py. eval/run.ts checks parity on a fixture.
const STOP = new Set(`a an the and or of to in on for by with from at as is are was were be been being this that these those
it its into under over per such any all each other than then there their them they he she his her him you your
will shall should must may can could would not no nor if but so also only within upto up who whom which what when
where while about above below after before between during through same both either etc i.e e.g viz via has have had
do does did one two three four five six seven eight nine ten s`.split(/\s+/));

export function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) w = w.slice(0, -3) + 'y';
  else if (w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 5 && w.endsWith('ed')) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue;
    out.push(stem(w));
  }
  return out;
}

/* ------------------------------------------------------------------ search */

export interface Hit { doc: number; score: number; cover: number }

/** BM25F: the index stores each term's saturated, field-weighted frequency as one byte. */
export function search(ix: Index, query: string, allowed: (d: number) => boolean, k = 30): Hit[] {
  const qt = [...new Set(tokenize(query))];
  const acc = new Map<number, number>();
  const cover = new Map<number, number>();
  for (const t of qt) {
    const id = ix.terms.get(t);
    if (id === undefined) continue;
    const n = ix.df[id];
    const idf = Math.log(1 + (ix.n - n + 0.5) / (n + 0.5));
    let p = ix.offsets[id], doc = 0;
    for (let i = 0; i < n; i++) {
      let d = 0, shift = 0, b = 0;
      do { b = ix.post[p++]; d |= (b & 0x7f) << shift; shift += 7; } while (b & 0x80);
      doc += d;
      const w = ix.post[p++] / 255;
      if (allowed(doc)) { acc.set(doc, (acc.get(doc) ?? 0) + idf * w); cover.set(doc, (cover.get(doc) ?? 0) + 1); }
    }
  }
  return [...acc].map(([doc, score]) => ({ doc, score, cover: cover.get(doc)! })).sort((a, b) => b.score - a.score || a.doc - b.doc).slice(0, k);
}

/* ------------------------------------------------------------------ facets */

export type Caste = 'SC' | 'ST' | 'OBC' | 'Minority' | 'General';
export interface Facets {
  state?: string;
  otherStates: string[];
  roles: string[];        // keys of meta.occ
  said: Record<string, string>; // the word the person used for each role
  gender?: 'f' | 'm';
  caste?: Caste;
  age?: number;
  income?: number;        // rupees a year
  disability?: boolean;
  bpl?: boolean;
  children?: boolean;
  needs: string[];        // keys of NEEDS
  members?: string[];     // special memberships the person has stated (keys of meta.members)
  notMembers?: string[];  // memberships the person has said they do not have
  level?: 'school' | 'higher';
}

/** Conditions only some people meet. "Only if you ..." in plain words, and the question that settles it. */
export const MEMBER_TEXT: Record<string, { only: string; ask: string; said: RegExp }> = {
  exservice: { only: 'Only if you, or your late husband or parent, served in the armed forces.', ask: 'Did you, or your husband or parent, serve in the armed forces?', said: /\b(ex-?servicem[ae]n|ex servicem[ae]n|army|soldier|armed forces|military|veteran|navy|air force|bsf|crpf)\b/i },
  board: { only: 'Only if you are registered with a construction or labour welfare board.', ask: 'Are you registered with a construction or labour welfare board?', said: /\b(registered (with|in) (the )?[a-z ]{0,30}board|labour card|bocw|welfare board)\b/i },
  govemp: { only: 'Only if you are a government employee or pensioner.', ask: 'Are you a government employee or pensioner?', said: /\b(government (employee|servant|job)|govt (employee|job)|work for the government)\b/i },
  journalist: { only: 'Only if you are a working or accredited journalist.', ask: 'Are you a journalist?', said: /\b(journalist|reporter|patrakar|media)\b/i },
  freedom: { only: 'Only if you are a freedom fighter or from a freedom fighter’s family.', ask: 'Is anyone in your family a freedom fighter?', said: /\b(freedom fighter|swatantrata)\b/i },
  victim: { only: 'Only if you were the victim of a crime, riot or disaster that it names.', ask: 'Were you affected by a crime, riot or disaster?', said: /\b(victim|riot|acid attack|terror|naxal|disaster)\b/i },
  coop: { only: 'Only if you are a member of a cooperative society.', ask: 'Are you a member of a cooperative society?', said: /\b(cooperative|co-operative|pacs)\b/i },
  prisoner: { only: 'Only if someone in your family is in prison.', ask: 'Is anyone in your family in prison?', said: /\b(prison|jail)\b/i },
  police: { only: 'Only if you or your family serve in the police.', ask: 'Do you or your family serve in the police?', said: /\b(police|constable|home guard)\b/i },
  industrial: { only: 'Only if you work in the particular industry it names.', ask: 'Do you work in beedi, salt, mines, plantations, coir or powerloom?', said: /\b(beedi|bidi|salt|mine|mines|plantation|tea garden|rubber|coir|powerloom|silicosis)\b/i },
  refugee: { only: 'Only if you are a refugee or displaced person.', ask: 'Are you a refugee or displaced person?', said: /\b(refugee|displaced|migrant from)\b/i },
  bonded: { only: 'Only if you were a bonded labourer or a manual scavenger.', ask: 'Were you a bonded labourer or a manual scavenger?', said: /\b(bonded|manual scaveng\w*|safai karamchari|sanitation worker)\b/i },
};

const ALIASES: [RegExp, string][] = [
  [/\b(u\.?p\.?|uttar pradesh|lucknow|kanpur|varanasi|banaras|agra|prayagraj|allahabad|meerut|gorakhpur|noida|ghaziabad|bareilly|aligarh)\b/i, 'Uttar Pradesh'],
  [/\b(m\.?p\.?|madhya pradesh|bhopal|indore|gwalior|jabalpur|ujjain)\b/i, 'Madhya Pradesh'],
  [/\b(t\.?n\.?|tamil ?nadu|chennai|madras|coimbatore|madurai|tiruchirappalli|trichy|salem|tirunelveli)\b/i, 'Tamil Nadu'],
  [/\b(maharashtra|mumbai|bombay|pune|nagpur|nashik|aurangabad|thane|kolhapur|solapur)\b/i, 'Maharashtra'],
  [/\b(kerala|kochi|cochin|thiruvananthapuram|trivandrum|kozhikode|calicut|kollam|alappuzha|thrissur)\b/i, 'Kerala'],
  [/\b(delhi|new delhi|ncr)\b/i, 'Delhi'],
  [/\b(haryana|gurugram|gurgaon|faridabad|rohtak|hisar|panipat|karnal|ambala)\b/i, 'Haryana'],
  [/\b(punjab|ludhiana|amritsar|jalandhar|patiala)\b/i, 'Punjab'],
  [/\b(rajasthan|jaipur|jodhpur|udaipur|kota|bikaner|ajmer)\b/i, 'Rajasthan'],
  [/\b(gujarat|ahmedabad|surat|vadodara|baroda|rajkot|bhavnagar)\b/i, 'Gujarat'],
  [/\b(bihar|patna|gaya|muzaffarpur|bhagalpur|darbhanga)\b/i, 'Bihar'],
  [/\b(west bengal|bengal|kolkata|calcutta|howrah|siliguri|durgapur|asansol)\b/i, 'West Bengal'],
  [/\b(odisha|orissa|bhubaneswar|cuttack|puri|rourkela)\b/i, 'Odisha'],
  [/\b(karnataka|bengaluru|bangalore|mysuru|mysore|mangaluru|mangalore|hubli|belagavi)\b/i, 'Karnataka'],
  [/\b(andhra pradesh|andhra|visakhapatnam|vizag|vijayawada|guntur|tirupati)\b/i, 'Andhra Pradesh'],
  [/\b(telangana|hyderabad|warangal|karimnagar)\b/i, 'Telangana'],
  [/\b(assam|guwahati|dibrugarh|silchar)\b/i, 'Assam'],
  [/\b(jharkhand|ranchi|jamshedpur|dhanbad|bokaro)\b/i, 'Jharkhand'],
  [/\b(chhattisgarh|chattisgarh|raipur|bilaspur|durg|bhilai)\b/i, 'Chhattisgarh'],
  [/\b(uttarakhand|uttaranchal|dehradun|haridwar|nainital)\b/i, 'Uttarakhand'],
  [/\b(himachal|himachal pradesh|shimla|manali|dharamshala|mandi)\b/i, 'Himachal Pradesh'],
  [/\b(jammu|kashmir|j ?& ?k|srinagar)\b/i, 'Jammu and Kashmir'],
  [/\b(ladakh|leh|kargil)\b/i, 'Ladakh'],
  [/\b(goa|panaji|margao)\b/i, 'Goa'],
  [/\b(puducherry|pondicherry|karaikal)\b/i, 'Puducherry'],
  [/\b(chandigarh)\b/i, 'Chandigarh'],
  [/\b(sikkim|gangtok)\b/i, 'Sikkim'],
  [/\b(meghalaya|shillong)\b/i, 'Meghalaya'],
  [/\b(manipur|imphal)\b/i, 'Manipur'],
  [/\b(mizoram|aizawl)\b/i, 'Mizoram'],
  [/\b(nagaland|kohima|dimapur)\b/i, 'Nagaland'],
  [/\b(tripura|agartala)\b/i, 'Tripura'],
  [/\b(arunachal|arunachal pradesh|itanagar)\b/i, 'Arunachal Pradesh'],
  [/\b(andaman|nicobar|port blair)\b/i, 'Andaman and Nicobar Islands'],
  [/\b(lakshadweep|kavaratti)\b/i, 'Lakshadweep'],
  [/\b(dadra|nagar haveli|daman|diu|silvassa)\b/i, 'Dadra & Nagar Haveli and Daman & Diu'],
];

/** How a person describes themselves, mapped onto the beneficiary groups the build script tags. */
export const ROLE_WORDS: Record<string, RegExp> = {
  farmer: /\b(farmers?|kisans?|farming|cultivat\w*|agricultur\w*|crops?|paddy|wheat|sugarcane|cotton|orchard|my (field|land))\b/i,
  fisher: /\b(fisher\w*|fishing|fish|boat)\b/i,
  student: /\b(students?|studying|study|college|school|class \d+|degree|engineering|university|b\.?a|b\.?sc|b\.?tech|mbbs|ph\.?d)\b/i,
  vendor: /\b(street vendors?|vendors?|hawkers?|thela|cart|stall|sell(ing)? (vegetables|fruits?|tea|food|snacks))\b/i,
  construction: /\b(construction|mason|brick ?kiln|building site)\b/i,
  labourer: /\b(labou?rers?|daily wages?|wage worker|workers?|labou?r|mgnrega|nrega|coolie|domestic help|maid|drivers?|auto|rickshaw|porter|loader|cleaner|sweeper|rag ?picker|watchman|security guard)\b/i,
  artisan: /\b(tailor\w*|stitch\w*|sew\w*|weav\w*|handloom|artisans?|crafts?\w*|potters?|pottery|carpenters?|cobblers?|blacksmiths?|embroider\w*)\b/i,
  widow: /\b(widows?|widowed|husband (died|passed|expired|is no more)|lost my husband)\b/i,
  senior: /\b(senior citizens?|old age|elderly|retired)\b/i,
  business: /\b(business|shop|entrepreneurs?|startup|start-up|self[- ]employed|enterprise|msme)\b/i,
  exservice: /\b(ex-servicem[ae]n|ex servicem[ae]n|veterans?|retired (soldier|army)|served in the army)\b/i,
  mother: /\b(pregnant|expecting|new mother|newborn|new-born|my baby|maternity)\b/i,
  jobseeker: /\b(unemployed|jobless|no job|looking for (a )?(job|work)|job seeker|lost my job)\b/i,
  sport: /\b(athletes?|sportsperson|sports|players?|wrestler|boxer)\b/i,
  artist: /\b(artists?|musicians?|dancers?|singers?|painters?|writers?|folk)\b/i,
  transgender: /\b(transgender|trans woman|trans man|third gender|kinnar|hijra)\b/i,
  research: /\b(researchers?|ph\.?d|scientists?|postdoc|research)\b/i,
  livestock: /\b(dairy|cattle|cows?|buffalo\w*|goats?|sheep|poultry|hens?|milk)\b/i,
};

/** Plain words for each role, used in queries and in the "what I understood" sentence. */
export const ROLE_LABEL: Record<string, string> = {
  farmer: 'farmer', fisher: 'fisher', student: 'student', vendor: 'street vendor', construction: 'construction worker',
  labourer: 'labourer', artisan: 'artisan or tailor', widow: 'widow', senior: 'senior citizen', business: 'small business owner',
  exservice: 'ex-serviceman', mother: 'pregnant or new mother', girl: 'girl child', jobseeker: 'job seeker', sport: 'sportsperson',
  artist: 'artist', transgender: 'transgender person', research: 'researcher', livestock: 'livestock keeper', disabled: 'person with a disability',
};
const ROLE_QUERY: Record<string, string> = {
  farmer: 'farmer', fisher: 'fishermen', student: 'student scholarship', vendor: 'street vendor', construction: 'construction worker',
  labourer: 'labourer worker', artisan: 'artisan', widow: 'widow', senior: 'senior citizen old age', business: 'entrepreneur business',
  exservice: 'ex servicemen', mother: 'pregnant women mother', girl: 'girl child', jobseeker: 'unemployed youth', sport: 'sports',
  artist: 'artist', transgender: 'transgender', research: 'research fellowship', livestock: 'animal husbandry dairy', disabled: 'disability',
};

export const NEEDS: Record<string, { words: RegExp; q: string; alt: string; label: string }> = {
  house: { words: /\b(house|housing|home|shelter|roof|hut|awas|homeless)\b/i, q: 'housing assistance', alt: 'house construction grant', label: 'a home' },
  loan: { words: /\b(loans?|credit|capital|interest|borrow)\b/i, q: 'loan subsidy', alt: 'credit interest subvention', label: 'a loan' },
  pension: { words: /\b(pension|monthly support|old age support)\b/i, q: 'pension', alt: 'monthly financial assistance', label: 'a pension' },
  education: { words: /\b(scholarships?|fees?|education|tuition|studies|hostel|books)\b/i, q: 'scholarship education', alt: 'education financial assistance', label: 'education costs' },
  health: { words: /\b(treatment|medical|hospital|illness|ill|sick|surgery|cancer|disease|health|medicines?|dialysis|operation)\b/i, q: 'medical treatment assistance', alt: 'health financial assistance', label: 'medical treatment' },
  irrigation: { words: /\b(drip|sprinkler|irrigation|borewell|bore well|tube ?well|farm pond)\b/i, q: 'micro irrigation drip sprinkler subsidy', alt: 'irrigation per drop more crop', label: 'irrigation' },
  croploss: { words: /\b(crop (loss|damage|failure)|lost (my|the) crop|drought|flood|hailstorm|pests?|crops? (were |got )?(destroyed|damaged|failed))\b/i, q: 'crop loss compensation', alt: 'crop damage insurance relief', label: 'help after crop loss' },
  insurance: { words: /\b(insurance|insured|bima)\b/i, q: 'insurance', alt: 'insurance premium', label: 'insurance' },
  training: { words: /\b(training|skills?|course|learn)\b/i, q: 'skill training', alt: 'training stipend', label: 'training' },
  job: { words: /\b(job|employment|work|wages?|income support)\b/i, q: 'employment', alt: 'wage employment', label: 'work' },
  equipment: { words: /\b(tools?|machines?|sewing machine|equipment|kit|net|nets|boat|tractor|cart|wheel|loom|wheelchair|hearing aid|aids?)\b/i, q: 'equipment assistance', alt: 'tools kit subsidy', label: 'tools or equipment' },
  marriage: { words: /\b(marriage|wedding|married off)\b/i, q: 'marriage assistance', alt: 'marriage financial assistance', label: 'marriage costs' },
  food: { words: /\b(ration|food|grain|hunger)\b/i, q: 'food grain ration', alt: 'food security', label: 'food' },
  business: { words: /\b(start (a|my) business|expand|set up (a|my) (shop|unit)|shop|business)\b/i, q: 'self employment business', alt: 'entrepreneur financial assistance', label: 'a business' },
  children: { words: /\b(my (children|kids|son|daughter)'?s? (education|school|studies))\b/i, q: 'children education scholarship', alt: 'school students financial assistance', label: "children's schooling" },
  maternity: { words: /\b(pregnan\w*|delivery|maternity|newborn|baby)\b/i, q: 'maternity benefit', alt: 'pregnant women financial assistance', label: 'maternity support' },
  accident: { words: /\b(accident|death|died|injur\w*)\b/i, q: 'accident assistance', alt: 'death compensation', label: 'help after an accident or death' },
};

const NUM_WORDS: Record<string, number> = { thousand: 1e3, k: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, crore: 1e7, crores: 1e7 };

function parseIncome(t: string): number | undefined {
  const re = /(?:₹|rs\.?|rupees|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(thousand|k|lakhs?|lacs?|crores?)?\s*(?:rupees|rs)?\s*(?:a|per|every|\/|each)?\s*(month|year|annum|day|week|pm|pa)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const ctx = t.slice(Math.max(0, m.index - 40), m.index + m[0].length).toLowerCase();
    if (!/(earn|income|salary|make|making|get|paid|wage|we have|family has|about|around|only)/.test(ctx) && !/₹|rs|rupees/.test(m[0].toLowerCase())) continue;
    let v = parseFloat(m[1].replace(/,/g, ''));
    if (m[2]) v *= NUM_WORDS[m[2].toLowerCase()] ?? 1;
    const per = m[3].toLowerCase();
    if (per === 'month' || per === 'pm') v *= 12;
    else if (per === 'day') v *= 300;
    else if (per === 'week') v *= 52;
    if (v > 0) return Math.round(v);
  }
  const lakhs = /(?:income|earn\w*|salary)[^.]{0,30}?(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|lpa)/i.exec(t);
  if (lakhs) return Math.round(parseFloat(lakhs[1]) * 1e5);
  return undefined;
}

export function extract(text: string): Facets {
  const t = ' ' + text.replace(/\s+/g, ' ') + ' ';
  const f: Facets = { otherStates: [], roles: [], needs: [], said: {} };
  // state: prefer the place someone says they live
  const found: { s: string; at: number; live: boolean }[] = [];
  for (const [re, s] of ALIASES) {
    const g = new RegExp(re.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = g.exec(t))) {
      // "MP" and "UP" are only states in upper case; "up" is a common word
      if (/^(up|mp|tn|u\.p\.?|m\.p\.?|t\.n\.?)$/i.test(m[0]) && m[0] !== m[0].toUpperCase()) continue;
      const before = t.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
      found.push({ s, at: m.index, live: /(live|living|stay|staying|reside|based|settled|now) (in|at)\s*(\w+\s)?$/.test(before) });
    }
  }
  found.sort((a, b) => Number(b.live) - Number(a.live) || a.at - b.at);
  if (found.length) {
    f.state = found[0].s;
    f.otherStates = [...new Set(found.map((x) => x.s))].filter((s) => s !== f.state);
  }
  for (const [k, re] of Object.entries(ROLE_WORDS)) {
    const m = re.exec(t);
    if (m) { f.roles.push(k); f.said[k] = m[0].toLowerCase(); }
  }
  // "a farmer whose crop failed" should not also make someone a labourer because of the word "work"
  if (f.roles.includes('construction')) f.roles = f.roles.filter((r) => r !== 'labourer' || /labou?r/i.test(t));
  if (f.roles.includes('artisan') || f.roles.includes('vendor') || f.roles.includes('farmer') || f.roles.includes('fisher'))
    f.roles = f.roles.filter((r) => r !== 'labourer' || /labou?rer|daily wage|driver|rickshaw/i.test(t));
  if (f.roles.includes('research') && !f.roles.includes('student') && /ph\.?d/i.test(t)) f.roles.push('student');

  if (/\b(woman|women|female|girl|widow\w*|mother|wife|housewife|lady|daughter of|she|her husband|my husband|pregnant)\b/i.test(t) && !/\b(i am|i'm) a (man|boy)\b/i.test(t)) f.gender = 'f';
  else if (/\b(i am|i'm) a (man|boy|male)\b|\b(male|my wife|husband and father|father of)\b/i.test(t)) f.gender = 'm';
  if (f.roles.includes('transgender')) f.gender = undefined;
  if (f.gender === 'm') f.roles = f.roles.filter((r) => r !== 'mother' && r !== 'widow');

  if (/\b(scheduled caste|sc|dalit|harijan|valmiki|chamar|jatav)\b/i.test(t) && !/\bsc\.?\s?(degree|chemistry|physics)/i.test(t)) f.caste = 'SC';
  else if (/\b(scheduled tribe|st|tribal|adivasi)\b/i.test(t)) f.caste = 'ST';
  else if (/\b(obc|other backward|backward class|bc|mbc|ebc)\b/i.test(t)) f.caste = 'OBC';
  else if (/\b(muslims?|christians?|sikhs?|buddhists?|jains?|parsis?|minority|minorities)\b/i.test(t)) f.caste = 'Minority';
  else if (/\b(general category|general caste|open category|upper caste|ews)\b/i.test(t)) f.caste = 'General';

  const age = /\b(\d{1,3})\s*(?:-|\s)?(?:years?|yrs?)(?:\s|-)?(?:old|of age)?\b|\baged?\s*(\d{1,3})\b|\b(?:i am|i'm)\s*(\d{1,3})\b(?!\s*(?:rupees|rs|lakh|thousand|k\b|children|kids|acres?|bigha))/i.exec(t);
  if (age) {
    const a = +(age[1] ?? age[2] ?? age[3]);
    const ctx = t.slice(Math.max(0, age.index - 20), age.index).toLowerCase();
    if (a > 0 && a < 110 && !/(for|since|past|last|of)\s*$/.test(ctx)) f.age = a;
  }
  if (f.age !== undefined && f.age >= 60 && !f.roles.includes('senior')) f.roles.push('senior');

  f.income = parseIncome(t);
  if (/\b(bpl|below poverty line|antyodaya|yellow card)\b/i.test(t)) f.bpl = true;

  if (/\b(no disability|not disabled)\b/i.test(t)) f.disability = false;
  else if (/\b(disab\w*|divyang|handicap\w*|blind|deaf|wheelchair|polio|amput\w*|lost (a|my|one) (leg|arm|hand|eye)|visually impaired|hearing impaired|locomotor|cerebral palsy|autis\w*|dwarf\w*)\b/i.test(t)) f.disability = true;

  if (/\b(child|children|kids?|sons?|daughters?)\b/i.test(t)) f.children = true;

  f.members = Object.entries(MEMBER_TEXT).filter(([, m]) => m.said.test(t)).map(([k]) => k);
  f.notMembers = [];
  if (/\b(college|engineering|degree|universit\w*|graduat\w*|ph\.?d|b\.?a\b|b\.?sc|b\.?tech|b\.?com|mbbs|diploma|iti|polytechnic|class (11|12)|nursing course)\b/i.test(t)) f.level = 'higher';
  else if (/\b(class ([1-9]|10)(st|nd|rd|th)?|school|standard ([1-9]|10))\b/i.test(t)) f.level = 'school';

  for (const [k, n] of Object.entries(NEEDS)) if (n.words.test(t)) f.needs.push(k);
  if (f.needs.includes('croploss')) f.needs = f.needs.filter((n) => n !== 'insurance' && n !== 'job');
  if (f.needs.includes('business') && f.needs.includes('loan')) f.needs = f.needs.filter((n) => n !== 'job');
  if (!f.needs.length) {
    // what people in this situation most often ask for, used only when no need was said
    const d: Record<string, string> = { student: 'education', widow: 'pension', senior: 'pension', mother: 'maternity', research: 'education', jobseeker: 'training' };
    for (const r of f.roles) if (d[r] && !f.needs.includes(d[r])) f.needs.push(d[r]);
  }
  // "I do tailoring" describes the work, not a need for a job
  if (f.needs.includes('job') && f.roles.length && !/\b(need|want|looking for|find)\b[^.]{0,20}\b(job|work|employment)/i.test(t)) f.needs = f.needs.filter((n) => n !== 'job');
  return f;
}

/* --------------------------------------------------------------- the funnel */

export const Out = { Standing: 0, State: 1, Rule: 2, Need: 3 } as const;
export interface RuleReason { code: 'women' | 'caste' | 'disability' | 'age' | 'income' | 'org' | 'group' | 'member' | 'level'; text: string }

export function memberBits(ix: Index, keys: string[] | undefined): number {
  let m = 0;
  for (const k of keys ?? []) { const i = ix.meta.members.indexOf(k); if (i >= 0) m |= 1 << i; }
  return m;
}
/** Memberships stated, plus the ones a role makes likely (a construction worker is usually registered with the board). */
function likelyMembers(ix: Index, f: Facets): number {
  const k = [...(f.members ?? [])];
  if (f.roles.includes('construction')) k.push('board');
  if (f.roles.includes('exservice')) k.push('exservice');
  return memberBits(ix, k);
}

const CASTE_BIT: Record<Caste, number> = { SC: 1, ST: 2, OBC: 4, Minority: 8, General: 0 };
export const CASTE_WORDS: Record<number, string> = { 1: 'Scheduled Caste', 2: 'Scheduled Tribe', 4: 'Other Backward Class', 8: 'minority community' };

export function occBits(ix: Index, keys: string[]): number {
  let m = 0;
  for (const k of keys) { const i = ix.meta.occ.indexOf(k); if (i >= 0) m |= 1 << i; }
  return m;
}

/** Roles a person can claim, including the ones a fact implies (a parent can apply for a child's scholarship). */
function roleMask(ix: Index, f: Facets): number {
  const r = new Set(f.roles);
  if (f.children) { r.add('student'); r.add('girl'); }
  if (f.disability) r.add('disabled');
  if (f.gender === 'f') { r.add('girl'); r.add('mother'); }
  if (f.roles.includes('construction')) r.add('labourer');
  if (f.roles.includes('farmer')) { r.add('livestock'); r.add('labourer'); }
  if (f.roles.includes('fisher')) r.add('livestock');
  if (f.roles.includes('artisan') || f.roles.includes('vendor')) { r.add('business'); r.add('labourer'); }
  if (f.roles.includes('business')) r.add('artisan');
  if (f.roles.includes('jobseeker')) { r.add('labourer'); r.add('student'); }
  if (f.roles.includes('research')) r.add('student');
  if (f.roles.includes('widow')) r.add('senior');
  return occBits(ix, [...r]);
}

/** Why a scheme is written for someone else, or null if nothing the person said rules it out. */
export function ruleOut(ix: Index, d: number, f: Facets): RuleReason | null {
  const r = ix.meta.docs[d];
  const [, , women, caste, dis, aMin, aMax, inc, , org, , strict] = r;
  if (org) return { code: 'org', text: 'written for organisations' };
  if (women && f.gender === 'm') return { code: 'women', text: 'for women' };
  if (caste && f.caste) {
    const mine = CASTE_BIT[f.caste];
    if (!(caste & mine)) return { code: 'caste', text: 'for another category' };
  }
  if (dis && !f.disability) return { code: 'disability', text: 'for people with a disability' };
  if (f.age !== undefined && ((aMin && f.age < aMin) || (aMax && f.age > aMax))) return { code: 'age', text: 'for another age group' };
  if (inc && f.income !== undefined && f.income > inc) return { code: 'income', text: 'income limit below yours' };
  if (r[15] & memberBits(ix, f.notMembers)) return { code: 'member', text: 'only for a group you said you are not in' };
  if (f.level && r[16] && f.roles.includes('student') && (r[16] === 1) !== (f.level === 'school')) return { code: 'level', text: f.level === 'higher' ? 'for school students' : 'for college students' };
  if (strict && (f.roles.length || f.children)) {
    const mine = roleMask(ix, f);
    if (!(strict & mine)) return { code: 'group', text: 'for another occupation' };
  }
  return null;
}

export interface Query { text: string; round: number; hits: number; top: number; weak: boolean; from?: string }
export interface Ranked { doc: number; score: number; fit: number }
export interface FollowUp { key: 'state' | 'income' | 'caste' | 'gender' | 'age' | 'member'; member?: string; question: string; options: { label: string; value: string; removes: number }[] }
export interface Result {
  facets: Facets;
  status: Uint8Array;          // Out per doc
  reason: (RuleReason | null)[];
  queries: Query[];
  matched: Ranked[];           // standing after the need stage, best first
  top: Ranked[];               // the few shown in full
  followUps: FollowUp[];
  counts: { all: number; afterState: number; afterRules: number; afterNeed: number; shown: number };
  empty: 'none' | 'nothing-understood' | 'no-match';
}

const SYN: [RegExp, string][] = [
  [/\bwage\b/, 'employment'], [/\bsubsidy\b/, 'assistance'], [/\btailoring\b/, 'stitching sewing'], [/\bhousing\b/, 'house'],
  [/\bwidow\b/, 'destitute women'], [/\bstreet vendor\b/, 'hawker vending'], [/\bloan\b/, 'credit'], [/\bfishermen\b/, 'fisheries fisherfolk'],
  [/\bscholarship\b/, 'stipend'], [/\bdisability\b/, 'divyang handicapped'], [/\bfarmer\b/, 'agriculture kisan'], [/\bpension\b/, 'monthly allowance'],
  [/\bmedical\b/, 'health'], [/\bartisan\b/, 'handicraft weaver'], [/\bcompensation\b/, 'relief'], [/\bemployment\b/, 'livelihood'],
  [/\bsenior citizen\b/, 'elderly aged'], [/\bentrepreneur\b/, 'self employment'], [/\btransgender\b/, 'third gender'],
];

function broaden(q: string): string {
  let out = q;
  for (const [re, s] of SYN) if (re.test(out)) out = out.replace(re, s);
  return out;
}

function trim12(words: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words.join(' ').split(/\s+/)) {
    if (!w || seen.has(w)) continue;
    seen.add(w); out.push(w);
  }
  return out.slice(0, 11).join(' ');
}

/** TOOLS_POLICY: two to four short neutral facet queries, no scheme names, no punctuation. */
export function formQueries(f: Facets, raw: string): string[] {
  const place = f.state ? f.state.replace(/&/g, 'and') : 'India';
  const roles = f.roles.filter((r) => r !== 'senior' || f.roles.length === 1);
  const who = roles.map((r) => {
    const said = (f.said?.[r] ?? '').replace(/[^a-z ]/g, '');
    return said && !ROLE_QUERY[r].includes(said) ? `${said} ${ROLE_QUERY[r]}` : ROLE_QUERY[r];
  });
  const needs = f.needs.map((n) => NEEDS[n].q);
  const cons: string[] = [];
  if (f.caste && f.caste !== 'General') cons.push({ SC: 'scheduled caste', ST: 'scheduled tribe', OBC: 'backward class', Minority: 'minority' }[f.caste]);
  if (f.disability) cons.push('disability');
  if (f.income !== undefined && f.income < 300000) cons.push('low income');
  if (f.gender === 'f' && !roles.includes('widow') && !roles.includes('mother')) cons.push('women');
  const q: string[] = [];
  if (who.length || needs.length) {
    q.push(trim12([place, who[0] ?? '', needs[0] ?? 'financial assistance', 'eligibility']));
    if (needs.length > 1 || who.length > 1) q.push(trim12([who[1] ?? who[0] ?? '', needs[1] ?? needs[0] ?? 'assistance', 'benefits']));
    if (cons.length) q.push(trim12([who[0] ?? '', ...cons, needs[0] ?? 'scheme']));
    if (f.children && !roles.includes('student') && (!f.needs.length || f.needs.some((n) => n === 'education' || n === 'children'))) q.push(trim12([place, 'children education scholarship', cons[0] ?? '']));
    else if (who.length > 2 || needs.length > 2) q.push(trim12([who[2] ?? who[0] ?? '', needs[2] ?? needs[0] ?? 'assistance']));
    if (q.length < 2) q.push(trim12([who[0] ?? '', needs[0] ? NEEDS[f.needs[0]].alt : 'financial assistance', cons[0] ?? 'benefits']));
  } else if (cons.length) {
    q.push(trim12([place, ...cons, 'financial assistance']));
    q.push(trim12([...cons, 'welfare scheme benefits']));
  } else {
    // nothing recognised: search with the person's own content words, as the agent would
    const filler = /^(need|needs|help|want|please|scheme|schemes|government|govt|money|get|can|how|apply|support|assistance|benefit|benefits|yojana|tell|know|find|give|any|some|good|best|am|me|my|our|we)$/;
    const words = raw.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w) && !filler.test(w) && !/^\d+$/.test(w));
    if (words.length >= 2) q.push(trim12(words));
  }
  return [...new Set(q)].slice(0, 4);
}

const WEAK = 2.2;

/** Words that keep a scheme general even when it also names one crop or animal. */
const GENERAL = /\b(livestock|animal husbandry|agricultur\w*|farmers?|kisan|crops?|fasal)\b/i;

/** Groups a scheme name can be written for, and how to tell the person belongs to one. */
const FOR_OTHERS: [RegExp, (f: Facets, t: string) => boolean][] = [
  [/\b(students?|scholarships?|chhatravriti|vidyalaxmi|credit card scheme for students|student credit)\b/i, (f) => f.roles.includes('student') || f.roles.includes('research') || !!f.children],
  [/\b(purohits?|priests?|imams?|pujari)\b/i, (_f, t) => /\b(purohit|priest|imam|pujari)/i.test(t)],
  [/\b(fish\w*|matsya)\b/i, (f) => f.roles.includes('fisher')],
  [/\b(health workers?)\b/i, (_f, t) => /\b(health worker|asha|nurse|doctor)/i.test(t)],
  [/\b(tribals?)\b/i, (f) => f.caste === 'ST'],
];

/** Words in a scheme name that tie it to one crop, animal, product or kind of place. */
export const NICHE = /\b(coconut|palm|kera|coffee|tea|rubber|cardamom|spices?|arecanut|cashew|silk|sericulture|bamboo|mushroom|banana|mango|apple|saffron|jute|cotton|potato|aaloo|onion|chilli|pepper|honey|bee|beekeeping|dragon fruit|lotus|orchid|flowers?|phool|maize|millets?|pulses|oilseeds?|seeds?|coastal|coast|island|north eastern|himalayan|hill|desert|piggery|pig|sheep|goat|poultry|camel|horse|kadaknath|ornamental)\b/i;

export function run(ix: Index, text: string, given?: Facets): Result {
  const f = given ?? extract(text);
  const n = ix.n;
  const status = new Uint8Array(n);
  const reason: (RuleReason | null)[] = new Array(n).fill(null);
  const G = ix.meta.groups;
  for (let d = 0; d < n; d++) {
    const g = G[ix.meta.docs[d][1]];
    if (f.state && g !== 'Central government' && g !== f.state) { status[d] = Out.State; continue; }
    const r = ruleOut(ix, d, f);
    if (r) { status[d] = Out.Rule; reason[d] = r; }
  }
  const afterState = count(status, (s) => s !== Out.State);
  const afterRules = count(status, (s) => s === Out.Standing);
  const queries: Query[] = [];
  const nothing = !f.state && !f.roles.length && !f.needs.length && !f.caste && f.disability === undefined && f.gender === undefined && f.age === undefined && f.income === undefined;
  const allowed = (d: number) => status[d] === Out.Standing;
  const fused = new Map<number, number>();
  const firstQ = formQueries(f, text);
  if (!firstQ.length) {
    // nothing to search with: set nothing aside rather than pretend
    if (nothing) status.fill(Out.Standing);
    return finish(ix, f, status, reason, queries, [], afterState, afterRules, text.trim() ? 'nothing-understood' : 'none');
  }
  const rawOnly = !f.roles.length && !f.needs.length && !f.caste && !f.disability;
  // with nothing recognised, a scheme must contain most of the person's own words to count
  const searchQ = (q: string) => {
    const h = search(ix, q, allowed, 30);
    if (!rawOnly) return h;
    const need = Math.max(2, Math.ceil(new Set(tokenize(q)).size * 0.6));
    return h.filter((x) => x.cover >= need);
  };
  for (const q0 of firstQ) {
    let q = q0, round = 1, from: string | undefined;
    let hits = searchQ(q);
    let top = hits[0]?.score ?? 0;
    let weak = hits.length < 5 || top < WEAK;
    queries.push({ text: q, round, hits: hits.length, top, weak });
    // ITERATE: broaden with synonyms, then by dropping constraints; two rounds at most
    while (weak && round < 3) {
      from = q;
      round++;
      const nq = round === 2 ? broaden(q) : trim12(q.split(' ').filter((w) => !/^(low|income|eligibility|benefits|scheduled|caste|tribe|backward|class|minority|women)$/.test(w)));
      if (nq === q || !nq) break;
      q = nq;
      const h2 = searchQ(q);
      top = h2[0]?.score ?? 0;
      weak = h2.length < 5 || top < WEAK;
      queries.push({ text: q, round, hits: h2.length, top, weak, from });
      if ((h2[0]?.score ?? 0) > (hits[0]?.score ?? 0)) hits = h2;
    }
    // reciprocal rank fusion, but only of hits that carry real weight
    const floor = Math.max(1.2, (hits[0]?.score ?? 0) * 0.35);
    hits.forEach((h, rank) => { if (h.score >= floor) fused.set(h.doc, (fused.get(h.doc) ?? 0) + 1 / (12 + rank)); });
  }
  const mine = roleMask(ix, f);
  const likely = likelyMembers(ix, f);
  const wantsAward = /\b(award|medal|prize|samman|puraskar)\b/i.test(text);
  const said = occBits(ix, f.roles);
  const ranked: Ranked[] = [...fused].map(([doc, s]) => {
    const r = ix.meta.docs[doc];
    // ranking by eligibility fit first: written for someone like you, for a group you are not in, or an award rather than help
    let fit = 1;
    if (f.roles.length) fit *= r[10] & said ? 1.4 : r[10] & mine ? 1.1 : r[10] ? 0.45 : 0.9;
    if (r[11] & said) fit *= 1.25;
    if (f.roles.length && r[11] & ~mine) fit *= 0.75;
    if (!wantsAward && /\b(award|awards|puraskar|samman|prize|competition)\b/i.test(r[0]) && !/pension/i.test(r[0])) fit *= 0.3;
    // a scheme for one crop, animal or coast ranks below general schemes unless the person named it
    const niche = NICHE.exec(r[0]);
    if (niche && !GENERAL.test(r[0]) && !new RegExp(`\\b${niche[1].slice(0, 5)}`, 'i').test(text)) fit *= 0.3;
    // a scheme whose name is written for a group the person did not claim
    for (const [re, ok] of FOR_OTHERS) if (re.test(r[0]) && !ok(f, text)) { fit *= 0.4; break; }
    if (f.state && G[r[1]] === f.state) fit *= 1.3;
    if (r[3] && f.caste && r[3] & CASTE_BIT[f.caste]) fit *= 1.25;
    if (r[2] && f.gender === 'f') fit *= 1.1;
    if (r[4] && f.disability) fit *= 1.25;
    if (f.needs.some((k) => NEEDS[k].words.test(r[0]))) fit *= 1.3;
    // a condition the person has not said they meet: ex-serviceman, board member, journalist and so on
    if (r[15] & ~likely) fit *= 0.35;
    // then benefit value, as a tie-breaker
    const value = r[12] ? Math.min(1, Math.log10(r[12]) / 7) : 0;
    return { doc, fit, score: s * fit * (1 + 0.05 * value) };
  }).sort((a, b) => b.score - a.score || a.doc - b.doc);
  // a scheme must use at least one distinctive word of a stated need, or of who the person is
  const distinct = (q: string) => tokenize(q).filter((t) => { const id = ix.terms.get(t); return id !== undefined && ix.df[id] < ix.n * 0.08; });
  const needTerms = [...new Set(f.needs.flatMap((k) => distinct(NEEDS[k].q + ' ' + NEEDS[k].alt)))];
  const roleTerms = [...new Set(f.roles.flatMap((r) => distinct(ROLE_QUERY[r] + ' ' + (f.said[r] ?? ''))))];
  const has = (terms: string[]) => {
    const set = new Set<number>();
    for (const h of search(ix, terms.join(' '), (d) => fused.has(d), ix.n)) set.add(h.doc);
    return set;
  };
  // a need counts only where it is about as central as in the schemes most about it, anywhere in the country
  let needOk: Set<number> | null = null;
  if (needTerms.length) {
    const q = needTerms.join(' ');
    const best = search(ix, q, () => true, 1)[0]?.score ?? 0;
    needOk = new Set(search(ix, q, (d) => fused.has(d), ix.n).filter((h) => h.score >= best * 0.4).map((h) => h.doc));
    void has;
  }
  const roleOk = roleTerms.length ? has(roleTerms) : null;
  for (const r of ranked) if ((needOk && !needOk.has(r.doc)) && (roleOk ? !roleOk.has(r.doc) : true)) r.score = 0;
  ranked.sort((a, b) => b.score - a.score || a.doc - b.doc);
  const cut = ranked.length ? Math.max(1e-9, ranked[0].score * 0.18) : 0;
  const matched = ranked.filter((r) => {
    const row = ix.meta.docs[r.doc];
    // written for a group of people, none of which the person belongs to
    if (f.roles.length && row[10] && !(row[10] & mine)) return false;
    return r.score >= cut && (r.fit >= 0.5 || !f.roles.length || row[15]);
  }).slice(0, 60);
  const keep = new Set(matched.map((m) => m.doc));
  if (!matched.length && nothing) status.fill(Out.Standing);
  else for (let d = 0; d < n; d++) if (status[d] === Out.Standing && !keep.has(d)) status[d] = Out.Need;
  return finish(ix, f, status, reason, queries, matched, afterState, afterRules, matched.length ? 'none' : nothing ? 'nothing-understood' : 'no-match');
}

function count(a: Uint8Array, p: (s: number) => boolean) { let c = 0; for (const s of a) if (p(s)) c++; return c; }

function finish(ix: Index, f: Facets, status: Uint8Array, reason: (RuleReason | null)[], queries: Query[], matched: Ranked[],
  afterState: number, afterRules: number, empty: Result['empty']): Result {
  const top = matched.slice(0, 6);
  return {
    facets: f, status, reason, queries, matched, top, followUps: followUps(ix, f, matched),
    counts: { all: ix.n, afterState, afterRules, afterNeed: matched.length, shown: top.length }, empty,
  };
}

/** Ask only about facts that would change the answer, and say how many schemes each answer sets aside. */
function followUps(ix: Index, f: Facets, matched: Ranked[]): FollowUp[] {
  const out: FollowUp[] = [];
  const docs = matched.map((m) => m.doc);
  const removes = (g: Partial<Facets>) => docs.filter((d) => ruleOut(ix, d, { ...f, ...g })).length;
  if (!f.state) {
    out.push({ key: 'state', question: 'Which state do you live in?', options: [] });
  }
  // a special condition among the leading results decides more than anything else
  const asked = memberBits(ix, [...(f.members ?? []), ...(f.notMembers ?? [])]);
  const likely = likelyMembers(ix, f);
  const tally = new Map<number, number>();
  for (const d of docs.slice(0, 8)) {
    const open = ix.meta.docs[d][15] & ~asked;
    for (let b = 0; b < ix.meta.members.length; b++) if (open & (1 << b)) tally.set(b, (tally.get(b) ?? 0) + (likely & (1 << b) ? 0.5 : 1));
  }
  const lead = [...tally].sort((a, b) => b[1] - a[1])[0];
  if (lead && out.length < 2) {
    const k = ix.meta.members[lead[0]];
    out.push({ key: 'member', member: k, question: MEMBER_TEXT[k].ask, options: [
      { label: 'Yes', value: 'yes', removes: 0 },
      { label: 'No', value: 'no', removes: removes({ notMembers: [...(f.notMembers ?? []), k] }) },
    ] });
  }
  const byIncome = docs.filter((d) => ix.meta.docs[d][7]).length;
  const byCaste = docs.filter((d) => ix.meta.docs[d][3]).length;
  const byAge = docs.filter((d) => ix.meta.docs[d][5] || ix.meta.docs[d][6]).length;
  const cand: [number, FollowUp][] = [];
  if (f.income === undefined && byIncome) cand.push([byIncome, {
    key: 'income', question: 'Roughly how much does your family earn in a year?',
    options: [[60000, 'Under one lakh'], [200000, 'One to two and a half lakh'], [500000, 'Two and a half to eight lakh'], [1000000, 'More than eight lakh']]
      .map(([v, label]) => ({ label: label as string, value: String(v), removes: removes({ income: v as number }) })),
  }]);
  if (!f.caste && byCaste) cand.push([byCaste, {
    key: 'caste', question: 'Which category does your family belong to?',
    options: (['SC', 'ST', 'OBC', 'Minority', 'General'] as Caste[]).map((c) => ({
      label: { SC: 'Scheduled Caste', ST: 'Scheduled Tribe', OBC: 'Other Backward Class', Minority: 'Religious minority', General: 'General' }[c],
      value: c, removes: removes({ caste: c }),
    })),
  }]);
  if (f.age === undefined && byAge >= 3) cand.push([byAge * 0.8, {
    key: 'age', question: 'How old are you?',
    options: [[16, 'Under 18'], [25, '18 to 35'], [45, '36 to 59'], [65, '60 or older']]
      .map(([v, label]) => ({ label: label as string, value: String(v), removes: removes({ age: v as number }) })),
  }]);
  cand.sort((a, b) => b[0] - a[0]);
  for (const [, q] of cand) if (out.length < 2 && q.options.some((o) => o.removes > 0)) out.push(q);
  return out;
}

/* ------------------------------------------------------- plain speech rules */

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function below100(n: number): string {
  return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
}
function below1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? ONES[h] + ' hundred' : '', r ? (h ? 'and ' : '') + below100(r) : ''].filter(Boolean).join(' ');
}

/** Indian system: 800000 is "eight lakh", 12500000 is "one crore twenty-five lakh". */
export function words(n: number): string {
  n = Math.round(n);
  if (n === 0) return 'zero';
  const parts: string[] = [];
  const cr = Math.floor(n / 1e7); n %= 1e7;
  const lk = Math.floor(n / 1e5); n %= 1e5;
  const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push((cr >= 100 ? words(cr) : below100(cr)) + ' crore');
  if (lk) parts.push(below100(lk) + ' lakh');
  if (th) parts.push(below100(th) + ' thousand');
  if (n) parts.push(below1000(n));
  return parts.join(' ');
}

/** 800000 becomes 8,00,000 */
export function inr(n: number): string {
  const s = String(Math.round(n));
  if (s.length <= 3) return s;
  const last = s.slice(-3);
  return s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last;
}

export function rupees(n: number): string {
  return n >= 1000 ? `rupees ${inr(n)} (${words(n)})` : `rupees ${inr(n)}`;
}

const ABBR: [RegExp, string][] = [
  [/\bSC\/ST\b/g, 'Scheduled Caste or Scheduled Tribe'], [/\bOBC\b/g, 'Other Backward Class'], [/\bBPL\b/g, 'below poverty line'],
  [/\bPwDs?\b/g, 'persons with disabilities'], [/\bEWS\b/g, 'economically weaker section'], [/\bSHGs?\b/g, 'self-help groups'],
  [/\bDBT\b/g, 'direct bank transfer'], [/\bi\.e\.,?/g, 'that is'], [/\be\.g\.,?/g, 'for example'], [/\betc\./g, 'and so on'],
];

/** Rewrites one sentence of record text in the system prompt's style. Only symbols, units and grammatical person change. */
export function plain(s: string): string {
  let t = s.trim().replace(/\s+/g, ' ');
  t = t.replace(/^(tangible benefits?|intangible benefits?|benefits?|eligibility( criteria)?|details|note|financial assistance)\s*[:\-–]\s*/i, '');
  t = t.replace(/(?:₹|\bRs\.?|\bINR)\s*([\d,]+(?:\.\d+)?)(\/-)?(?:\s*(lakhs?|lacs?|crores?)\b)?(\/-)?/gi, (_m, num: string, _a, unit: string | undefined) => {
    let v = parseFloat(num.replace(/,/g, ''));
    if (unit) v *= /crore/i.test(unit) ? 1e7 : 1e5;
    return rupees(v);
  });
  t = t.replace(/\b(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?)\b(?![^()]*\))/gi, (_m, num: string, unit: string) =>
    rupeesless(parseFloat(num) * (/crore/i.test(unit) ? 1e7 : 1e5)));
  t = t.replace(/(\d)\s*%/g, '$1 per cent').replace(/\s*&\s*/g, ' and ').replace(/\s*>=\s*/g, ' at least ').replace(/\s*<=\s*/g, ' at most ')
    .replace(/\s*>\s*/g, ' more than ').replace(/\s*<\s*/g, ' less than ').replace(/\/-/g, '');
  for (const [re, w] of ABBR) t = t.replace(re, w);
  t = t.replace(/\b(the |an |a )?(applicant|beneficiary|candidate)('s|’s)\b/gi, 'your');
  t = t.replace(/\b(the |an |a )?(applicant|beneficiary|candidate)s? (is|are)\b/gi, 'you are')
    .replace(/\b(the |an |a )?(applicant|beneficiary|candidate)s? (has|have)\b/gi, 'you have')
    .replace(/\b(the |an |a )?(applicant|beneficiary|candidate)s? (was|were)\b/gi, 'you were')
    .replace(/\b(the |an |a )?(applicant|beneficiary|candidate)s? (does|do)\b/gi, 'you do')
    .replace(/\b(the |an |a )?(applicant|beneficiary|candidate)s? (should|must|shall|will|can|may|need|belong|holds?|owns?)\b/gi, 'you $3')
    .replace(/\byou (belong|hold|own)s\b/g, 'you $1');
  t = t.replace(/\bhis\/her\b|\bhis or her\b/gi, 'your').replace(/\bhe\/she\b|\bhe or she\b/gi, 'you').replace(/\bhim\/her\b/gi, 'you');
  t = t.replace(/(?<=[a-z])\/(?=[a-z])/gi, ' or ');
  // common words for the officialese that recurs most in the records
  t = t.replace(/\bthe ((?:monthly |annual |yearly )?(?:age|income|name|family income|family)) of you\b/gi, 'your $1')
    .replace(/\(([a-z -]+)\)\s*\(\1\)/g, '($1)')
    .replace(/\b([a-z][a-z ]{3,40}) \(\1\)/gi, '$1')
    .replace(/\beligible beneficiar(y|ies)\b/gi, (m) => (m[0] === 'E' ? 'People who qualify' : 'people who qualify'))
    .replace(/\bbeneficiaries aged\b/gi, (m) => (m[0] === 'B' ? 'People aged' : 'people aged'))
    .replace(/\s*,?\s*as follows\b/gi, '')
    .replace(/\bper annum\b/gi, 'a year').replace(/\bper month\b/gi, 'a month')
    .replace(/\bin the age group of\b/gi, 'aged').replace(/\bprior to\b/gi, 'before').replace(/\bupto\b/gi, 'up to')
    .replace(/\bavail(ed)? of\b/gi, 'get').replace(/\bshall\b/gi, 'must').replace(/\bbonafide\b/gi, 'genuine')
    .replace(/\b(a )?native of\b/gi, 'from').replace(/\bdomicile of\b/gi, 'permanent resident of')
    .replace(/\bfinancial assistance\b/gi, (m) => (m[0] === 'F' ? 'Money' : 'money'))
    .replace(/\bBelow Poverty Line\b/g, 'below poverty line')
    .replace(/\b(should|must) not exceed ([^.;]+?)(?=[.;]|$)/gi, '$1 be $2 or less');
  // a "Label: value" line reads better as a sentence
  // a "Label: value" line reads better as a sentence; a heading in front of a full sentence is dropped
  t = t.replace(/^([A-Z][A-Za-z ()'-]{2,40}):\s+(.+)$/, (_m, l: string, v: string) => /^[A-Z]/.test(v) ? v : `The ${l.trim().toLowerCase()} is ${v}`);
  t = t.replace(/^(eligibility|benefits?|details)\s+(?=[A-Z])/i, '');
  t = t.replace(/\s*:\s+/g, ', ').replace(/\s+([,.])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  t = t.replace(/[\s;:,-]+$/, '');
  if (!/[.!?]$/.test(t)) t += '.';
  return t;
}
function rupeesless(v: number) { return `${inr(v)} (${words(v)})`; }

export interface Span { start: number; end: number }
export interface Line { text: string; src: 'benefits' | 'eligibility' | 'details'; span: Span; tone?: 'fits' | 'unknown' | 'neutral' }
export interface Reading {
  onlyIf: string[];
  runBy: Line | null;
  runByFallback: string;
  get: Line[];
  qualify: Line[];
  moreConditions: number;
  unknown: string[];
}

/** Sentence spans of the original text, so the page can mark exactly what each plain line came from. */
export function sentenceSpans(t: string): Span[] {
  const spans: Span[] = [];
  let m: RegExpExecArray | null;
  // split at sentence ends that are not inside numbers like 2.5 or abbreviations like Rs.
  let start = 0;
  const ends: number[] = [];
  const endRe = /(?<!\b(?:Rs|No|Sr|Smt|Shri|Dr|St|Std|Govt|Dept|viz|i\.e|e\.g|etc|approx|Ltd|Pvt|Co|Sl|Rs\.\s?\d+))[.;](?=\s+[A-Z(“"0-9])|(?<=\S)\s+(?=Step \d)|(?<!\b(?:to|and|or|of|class|standard|std|from|than|upto|up)\.?)\s(?=\d{1,2}\.\s+[A-Z])/gi;
  while ((m = endRe.exec(t))) ends.push(m.index + (m[0].startsWith('.') || m[0].startsWith(';') ? 1 : 0));
  ends.push(t.length);
  for (const e of ends) {
    const seg = t.slice(start, e);
    const lead = seg.length - seg.trimStart().length;
    if (seg.trim().length > 2) spans.push({ start: start + lead, end: e });
    start = e;
  }
  return spans;
}

export interface Record5 { url: string; details: string; benefits: string; eligibility: string; documents: string }

export function read(ix: Index, d: number, rec: Record5, f: Facets): Reading {
  const row = ix.meta.docs[d];
  const group = ix.meta.groups[row[1]];
  // who runs it: a phrase in the details, or the location field the record carries
  let runBy: Line | null = null;
  const rb = /\b(?:implemented|administered|run|launched|managed|introduced|initiated|executed|operated|sponsored|funded)\s+by\s+(?:the\s+)?((?:[A-Z][\w&,'’-]*|of|and|for|the|&)(?:\s+(?:[A-Z][\w&,'’-]*|of|and|for|the|&))*)/.exec(rec.details);
  if (rb && rb[1].split(/\s+/).length >= 2) {
    const who = rb[1].replace(/[\s,]+(of|and|for|the)$/i, '').replace(/,$/, '');
    const span = { start: rb.index, end: rb.index + rb[0].length - (rb[1].length - who.length) };
    runBy = { text: `It is run by the ${who.replace(/^the\s+/i, '')}.`, src: 'details', span };
  }
  const runByFallback = group === 'Central government'
    ? `It is listed under the ${row[13].replace(/,(?=\S)/g, ', ') || 'Government of India'}${row[13] ? ', Government of India' : ''}.`
    : `It is a scheme listed for ${group}.`;

  const pick = (src: 'benefits' | 'eligibility', text: string, max: number, score: (s: string) => number) => {
    const spans = sentenceSpans(text).filter((s) => s.end - s.start > 12 && s.end - s.start < 420);
    const scored = spans.map((s, i) => ({ s, i, v: score(text.slice(s.start, s.end)) })).filter((x) => x.v > -1);
    const best = [...scored].sort((a, b) => b.v - a.v || a.i - b.i).slice(0, max).sort((a, b) => a.i - b.i);
    return { lines: best.map(({ s }) => ({ text: plain(text.slice(s.start, s.end)), src, span: s }) as Line), total: spans.length };
  };
  const get = pick('benefits', rec.benefits, 2, (s) =>
    (/₹|rs\.?\s?\d|rupees|lakh|crore|\d+\s?%/i.test(s) ? 3 : 0) + (/(assistance|grant|subsidy|scholarship|pension|loan|insurance|free|reimburse|compensation|stipend|award|incentive)/i.test(s) ? 2 : 0) - (s.length > 260 ? 1 : 0)).lines;

  const facts = f;
  const tone = (s: string): Line['tone'] => {
    const l = s.toLowerCase();
    if (facts.state && l.includes(facts.state.toLowerCase()) && /(resident|reside|domicile|native|belong|live)/.test(l) && !/\bnot\b/.test(l)) return 'fits';
    if (/income/.test(l)) return facts.income === undefined ? 'unknown' : 'fits';
    if (/(scheduled|caste|tribe|obc|backward|minority)/.test(l)) return facts.caste ? 'fits' : 'unknown';
    if (/\b(age|aged)\b/.test(l) && !/palm|tree|crop|vehicle|building/.test(l)) return facts.age === undefined ? 'unknown' : 'fits';
    return 'neutral';
  };
  const q = pick('eligibility', rec.eligibility, 4, (s) => {
    const l = s.toLowerCase();
    if (/^(eligibility|eligibility criteria)\W*$/.test(l.trim())) return -1;
    return (/(resident|domicile)/.test(l) ? 3 : 0) + (/(income|caste|tribe|age|years|women|widow|disab|farmer|student|bpl|land)/.test(l) ? 2 : 0) + (/(should|must|eligible)/.test(l) ? 1 : 0);
  });
  const qualify = q.lines.map((l) => ({ ...l, tone: tone(l.text) }));

  const unknown: string[] = [];
  const el = rec.eligibility.toLowerCase();
  if (row[7] && f.income === undefined) unknown.push(`Your family income. The limit it states is ${rupees(row[7])} a year.`);
  else if (/income/.test(el) && f.income === undefined && !row[7]) unknown.push('Your family income, which the eligibility text refers to.');
  if (row[3] && !f.caste) unknown.push(`Your category. It names ${maskWords(row[3])} applicants.`);
  if ((row[5] || row[6]) && f.age === undefined) unknown.push(`Your age. It states ${row[5] && row[6] ? `${row[5]} to ${row[6]} years` : row[5] ? `at least ${row[5]} years` : `at most ${row[6]} years`}.`);
  if (row[8] && !f.bpl) unknown.push('Whether your family has a below poverty line card.');
  if (/\b(land|acre|hectare)\b/.test(el) && f.roles.includes('farmer')) unknown.push('How much land you hold, and whether it is in your name.');
  if (/\bregistered\b/.test(el)) unknown.push('Whether you are registered with the body it names.');
  if (/caste certificate/i.test(rec.documents) && !f.caste) unknown.push('It asks for a caste certificate.');
  if (/income certificate/i.test(rec.documents)) unknown.push('It asks for an income certificate.');
  const stated = memberBits(ix, f.members);
  const onlyIf = ix.meta.members.filter((_, b) => row[15] & (1 << b) & ~stated).map((k) => MEMBER_TEXT[k].only);
  return { onlyIf, runBy, runByFallback, get, qualify, moreConditions: Math.max(0, q.total - qualify.length), unknown: unknown.slice(0, 4) };
}

function maskWords(m: number): string {
  const w = [1, 2, 4, 8].filter((b) => m & b).map((b) => CASTE_WORDS[b]);
  return w.length > 1 ? w.slice(0, -1).join(', ') + ' or ' + w[w.length - 1] : w[0];
}

/** Count as words, sentence-initial: 412 -> "Four hundred and twelve". */
export function countWords(n: number): string {
  const w = n === 0 ? 'no' : n < 1000 ? below1000(n) : words(n).replace(/ thousand (?=\w)/, ' thousand ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}
