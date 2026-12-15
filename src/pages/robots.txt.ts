import type { APIRoute } from 'astro';
import { url } from '~/lib/url';
export const GET: APIRoute = ({ site }) => new Response(`# People, search engines and AI tools are all welcome.\nUser-agent: *\nAllow: /\n\nSitemap: ${new URL(url('/sitemap.xml'), site)}\n`);
