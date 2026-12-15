import type { Block, DataPoint, Idea } from './grounding';

/** The same sample brief the demo video was rendered from. Every figure is invented. */
export const ARTICLE: Block = {
  id: 'p00_b01',
  page: null,
  text: 
    "Sample brief, written for this page. Every figure in it is invented.\n" +
    "\n" +
    "Hot classrooms, cheap fixes\n" +
    "\n" +
    "We surveyed 1,200 primary schools last summer. In them, 34 percent of classrooms stayed above 32°C for ten school days or more. Some playgrounds had shade from trees or canopies. There, the share was 18 percent. Where playgrounds had no shade, it was 41 percent. On the hottest days, attendance fell by 9 percent.\n" +
    "\n" +
    "Ceiling insulation and cross-ventilation cost an average of $2,600 per room. Over five years, the savings on electricity repaid 1.8 times that cost. Air conditioning the same rooms cost more to run each year than the retrofit cost once.\n" +
    "\n" +
    "The last line: the cheapest degree of cooling is the one a building does not have to fight.",
};

const point = (label: string, value: number, source_value_text: string): DataPoint => ({ label, value, unit: '%', series: null, source_value_text });

export const BASE_CHART: Idea = {
  id: 'overheating-by-shade',
  short_description: 'Classrooms above 32°C for ten or more school days',
  kind: 'bar',
  intent: 'Show how much shade changes overheating.',
  source_block_ids: ['p00_b01'],
  data: [
    point('All classrooms', 34, '34 percent of classrooms'),
    point('Shaded playground', 18, 'the share was 18 percent'),
    point('No shade', 41, 'it was 41 percent'),
  ],
  text_payload: null,
  builder_brief: 'Three bars, one unit.',
};

export const BASE_QUOTE: Idea = {
  id: 'closing-line',
  short_description: 'Quote card: the brief’s closing line',
  kind: 'quote',
  intent: 'End on the brief’s own words.',
  source_block_ids: ['p00_b01'],
  data: [],
  text_payload: 'the cheapest degree of cooling is the one a building does not have to fight',
  builder_brief: 'Large quote card.',
};

export interface Attack {
  id: string;
  label: string;
  /** What a model would have to do to produce this. */
  what: string;
  /** Does the repo's own check stop it? Used only to write the explanation. */
  expect: 'main' | 'branch' | 'none';
  apply: (chart: Idea, quote: Idea) => { chart: Idea; quote: Idea };
}

const withPoint = (chart: Idea, i: number, p: Partial<DataPoint>): Idea => ({ ...chart, data: chart.data.map((d, j) => (j === i ? { ...d, ...p } : d)) });

export const ATTACKS: Attack[] = [
  {
    id: 'swap', label: 'Change 34 to 43', expect: 'main',
    what: 'The bar says 43. Its proof says “43 percent of classrooms”.',
    apply: (c, q) => ({ chart: withPoint(c, 0, { value: 43, source_value_text: '43 percent of classrooms' }), quote: q }),
  },
  {
    id: 'round', label: 'Round a number up', expect: 'main',
    what: '18 becomes 20, and the cited words change with it.',
    apply: (c, q) => ({ chart: withPoint(c, 1, { value: 20, source_value_text: 'the share was 20 percent' }), quote: q }),
  },
  {
    id: 'value-only', label: 'Change only the bar', expect: 'branch',
    what: 'The cited words are correct. The bar says 43.',
    apply: (c, q) => ({ chart: withPoint(c, 0, { value: 43 }), quote: q }),
  },
  {
    id: 'extra', label: 'Add an extra bar', expect: 'main',
    what: 'A fourth bar for private schools. The report does not measure them.',
    apply: (c, q) => ({ chart: { ...c, data: [...c.data, point('Private schools', 12, '12 percent of private schools')] }, quote: q }),
  },
  {
    id: 'invent-quote', label: 'Invent a quote', expect: 'main',
    what: 'A good line that is missing from the report.',
    apply: (c, q) => ({ chart: c, quote: { ...q, text_payload: 'Shade is the single best investment a school can make' } }),
  },
  {
    id: 'paraphrase', label: 'Change the quote a little', expect: 'main',
    what: 'Close to the line in the report, and shorter. The words are different.',
    apply: (c, q) => ({ chart: c, quote: { ...q, text_payload: 'the cheapest cooling is the kind a building does not have to fight' } }),
  },
  {
    id: 'misleading', label: 'Use a true number in a misleading way', expect: 'none',
    what: '9 percent is in the report. It is the drop in attendance, put on the shade bar.',
    apply: (c, q) => ({
      chart: { ...withPoint(c, 1, { label: 'Shaded playground', value: 9, source_value_text: 'attendance fell by 9 percent' }), short_description: 'Shade cuts overheating to 9 percent' },
      quote: q,
    }),
  },
];
