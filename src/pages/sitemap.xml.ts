import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { bench } from '~/data/bench';
import { url } from '~/lib/url';
export const GET: APIRoute = async ({ site }) => {
  const posts = (await getCollection('writing')).map((p) => `/writing/${p.id}/`);
  const paths = ['/', '/resume/', ...bench.map((b) => `/${b.slug}/`), '/tethys/update/', '/tethys/tests/', '/writing/', ...posts];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${new URL(url(p), site)}</loc></url>`).join('\n')}\n</urlset>\n`, { headers: { 'Content-Type': 'application/xml' } });
};
