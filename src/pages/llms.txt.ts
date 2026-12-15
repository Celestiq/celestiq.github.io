import type { APIRoute } from 'astro';
import { me } from '~/data/me';
import { bench } from '~/data/bench';
import { summary, jobs, projects, other, education, skills } from '~/data/resume';
import { url } from '~/lib/url';
/** Plain Markdown for AI tools (llmstxt.org). Same facts as /resume/, nothing extra. */
export const GET: APIRoute = ({ site }) => {
  const at = (p: string) => new URL(url(p), site).href;
  const repo = (s: string) => bench.find((b) => b.slug === s)?.repo;
  return new Response(`# ${me.name}

> ${summary}

- Location: Bengaluru, India
- Email: ${me.email}
- GitHub: ${me.github}
- LinkedIn: ${me.linkedin}
- Résumé: ${at('/resume/')}

## Work
${jobs.map((j) => `### ${j.role}, ${j.org} (${j.when})\n${j.points.map((p) => `- ${p}`).join('\n')}`).join('\n\n')}

## Projects
${projects.map((p) => `### [${p.name}](${at(`/${p.slug}/`)})\n${p.kind}. ${p.text}\n- Stack: ${p.stack.join(', ')}\n- Code: ${repo(p.slug) ?? 'private, available for a walkthrough'}`).join('\n\n')}

### Other things I built
${other.map((t) => `- ${t}`).join('\n')}

## Education
${education.map((e) => `- ${e.what}, ${e.org} (${e.when})`).join('\n')}

## Skills
${skills.map((s) => `- ${s.group}: ${s.list.join(', ')}`).join('\n')}

## Writing
- [All essays](${at('/writing/')})
`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
