/**
 * Ranking checks, kept apart from the 28 tuned and 8 held-out situations so those figures stay as they were.
 * Each one names schemes that must stay out of the top three.
 */
export interface RankCheck { text: string; notTop3: RegExp; expect?: RegExp; why: string }

export const ranking: RankCheck[] = [
  { text: 'I am a farmer in Uttar Pradesh. I need help after crop loss.', notTop3: /coconut|palm|kera|coffee|coast/i, expect: /fasal bima|crop/i,
    why: 'no crop was named, so general crop insurance ranks above schemes for one crop or for the coast' },
  { text: 'I am a farmer in Bihar and I need a loan.', notTop3: /coconut|palm|kera|coffee|coast/i, expect: /kisan credit/i, why: 'the general farm loan comes first' },
  { text: 'I grow coconuts in Kerala and my trees were damaged in a storm', notTop3: /^$/, expect: /coconut|kera|palm/i, why: 'a named crop keeps its own scheme near the top' },
];
