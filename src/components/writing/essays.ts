import { getCollection, type CollectionEntry } from 'astro:content';

export type Essay = CollectionEntry<'writing'>['data'];

export const SUBSTACK = 'https://aayushessence.substack.com/';
export const FEED = 'https://aayushessence.substack.com/feed';

/** Essays that sit beside a project. The essay page and the index each show one small link. */
export const projectLinks: Record<string, { project: string }> = {
  'the-chokepoint-how-communication': { project: 'peerlink' },
  'why-we-need-a-decentralized-economy': { project: 'd-psgd' },
  'illusion-of-welfare-part-1-the-subsidized': { project: 'schemes' },
};

/** Long-form slugs the home page may use, mapped to the real Substack slugs. */
export const aliases: Record<string, string> = {
  'why-we-need-a-decentralized-economy-and-localized-governance': 'why-we-need-a-decentralized-economy',
  'the-chokepoint-how-communication-infrastructure-goes-from-open-to-extractive-every-time': 'the-chokepoint-how-communication',
};

/** Newest first. */
export async function essays(): Promise<Essay[]> {
  return (await getCollection('writing')).map((e) => e.data).sort((a, b) => +b.date - +a.date);
}

export const fmtDate = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The opening sentence. A very short first sentence takes the next one with it. */
export function firstSentence(text: string) {
  const parts = text.split(/(?<=[.?!])\s+/);
  let out = parts[0] ?? text;
  for (let i = 1; out.length < 45 && i < parts.length; i++) out += ' ' + parts[i];
  return out;
}
