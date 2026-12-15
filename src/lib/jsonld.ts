import { me } from '../data/me';
import { projects, skills, education, summary } from '../data/resume';

/** schema.org data for search engines and AI tools. It repeats what the visible pages say. */
export function graph(home: string, at: (p: string) => string, current?: string) {
  const id = `${home}#aayush`;
  const person = {
    '@type': 'Person', '@id': id, name: me.name, url: home, email: `mailto:${me.email}`, description: summary,
    jobTitle: 'AI Research Analyst', worksFor: { '@type': 'Organization', name: 'Turing' },
    address: { '@type': 'PostalAddress', addressLocality: 'Bengaluru', addressCountry: 'IN' },
    alumniOf: education.map((e) => ({ '@type': 'EducationalOrganization', name: e.org })),
    knowsAbout: skills.flatMap((s) => s.list), sameAs: [me.github, me.linkedin, me.substack],
  };
  const p = projects.find((x) => x.slug === current);
  const work = p && { '@type': 'CreativeWork', name: p.name, genre: p.kind, description: p.text, url: at(`/${p.slug}/`), keywords: p.stack.join(', '), author: { '@id': id } };
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': [person, ...(work ? [work] : [])] }).replace(/</g, '\\u003c');
}
