/**
 * Eight situations written after the rules were tuned on situations.ts, and run once.
 * Kept separate so the held-out figure stays honest.
 */
import type { Situation } from './situations.ts';

export const heldout: Situation[] = [
  { text: 'My husband died last year. I live in Uttarakhand with my mother-in-law and we have no income', expect: /widow|pension|destitute|vidhwa/i, why: 'widow pensions in Uttarakhand' },
  { text: 'I am a blind student in Delhi doing my BA', expect: /disab|blind|visual|divyang|braille|scholarship/i, why: 'disability scholarships' },
  { text: 'We grow sugarcane in Maharashtra and want a drip irrigation subsidy', expect: /irrigation|drip|sinchay|micro|per drop/i, why: 'PMKSY per drop more crop' },
  { text: 'I am a potter in Chhattisgarh and need money for a new wheel', expect: /potter|kumhar|craft|artisan|mati|clay|tool|upkaran/i, why: 'artisan tool schemes' },
  { text: 'girl in class 9 in West Bengal, parents are daily wage labourers', expect: /scholarship|kanyashree|girl|student|education|cycle/i, why: 'girl student schemes' },
  { text: 'I want to start a dairy unit in Punjab, I am from a Scheduled Caste family', expect: /dairy|livestock|cattle|loan|scheduled caste|self.?employ|entrepreneur/i, why: 'SC self-employment or dairy schemes' },
  { text: 'Senior citizen in Kerala, 72 years old, need help with medicines', expect: /senior|old age|elder|medic|health|pension|vayo/i, why: 'elderly care and health schemes' },
  { text: 'zzz 123 !!!', empty: true, why: 'nonsense' },
];
