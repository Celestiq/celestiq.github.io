// Pull The Civic Architect from Substack into src/content/writing/<slug>.json.
// Usage: node scripts/fetch-writing.mjs [feed URL or path to a saved feed.xml]
// Safe to rerun: posts in the feed are rewritten, images already on disk are kept,
// and posts that have dropped out of the feed are never deleted.
import { mkdir, readFile, writeFile, readdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, ELEMENT_NODE, TEXT_NODE } from 'ultrahtml';
import sharp from 'sharp';

const FEED = 'https://aayushessence.substack.com/feed';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/content/writing');
const IMG = join(ROOT, 'public/writing');
const MAX_W = 1600;
const WPM = 230;

const source = process.argv[2] ?? FEED;
const xml = /^https?:/.test(source)
  ? await (await fetch(source, { headers: { 'user-agent': 'portfolio-writing-sync' } })).text()
  : await readFile(source, 'utf8');

/* ---------- RSS ---------- */
const cdata = (s = '') => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim();
const tag = (item, name) => {
  const m = item.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`));
  return m ? cdata(m[1]) : '';
};
const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]).map((it) => ({
  title: decode(tag(it, 'title')),
  subtitle: decode(tag(it, 'description')),
  url: tag(it, 'link'),
  date: new Date(tag(it, 'pubDate')).toISOString(),
  cover: (it.match(/<enclosure[^>]*url="([^"]+)"/) ?? [])[1],
  html: tag(it, 'content:encoded'),
}));
if (!items.length) throw new Error('No <item> elements in the feed. Nothing written.');

const slugOf = (u) => new URL(u).pathname.replace(/^\/p\//, '').replace(/\/$/, '');
await mkdir(OUT, { recursive: true });
const existing = new Set((await readdir(OUT)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
const known = new Set([...existing, ...items.map((i) => slugOf(i.url))]);

/* ---------- text helpers ---------- */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™', times: '×', deg: '°', middot: '·', bull: '•', larr: '←', rarr: '→', eacute: 'é' };
function decode(s = '') {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1));
    return NAMED[e.toLowerCase()] ?? m;
  });
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => esc(s).replace(/"/g, '&quot;');
const cls = (n) => (n.attributes?.class ?? '').split(/\s+/);
const has = (n, c) => cls(n).includes(c);
const dataAttrs = (n) => { try { return JSON.parse(decode(n.attributes?.['data-attrs'] ?? '{}')); } catch { return {}; } };
const textOf = (n) => n.type === TEXT_NODE ? decode(n.value) : (n.children ?? []).map(textOf).join('');
const idify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'section';

/** Substack wraps images in a CDN fetch URL; the original S3 address is stable across rebuilds. */
function originalImage(u) {
  if (!u) return u;
  const i = u.indexOf('/https%3A');
  return i >= 0 ? decodeURIComponent(u.slice(i + 1)) : u;
}

function cleanHref(href = '') {
  href = decode(href).trim();
  if (!href || /^javascript:/i.test(href)) return '';
  try {
    const u = new URL(href, 'https://aayushessence.substack.com');
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|r$|ref$|action$|triedRedirect|token)/.test(k)) u.searchParams.delete(k);
    // Links to his own posts stay on this site when we have the post.
    if (u.hostname === 'aayushessence.substack.com' && u.pathname.startsWith('/p/')) {
      const s = slugOf(u.href);
      if (known.has(s)) return `/writing/${s}/${u.hash.startsWith('#footnote') ? '' : u.hash}`;
    }
    if (u.hostname === 'aayushessence.substack.com' && u.hash.startsWith('#footnote')) return u.hash;
    return u.href;
  } catch { return href; }
}

/* ---------- images ---------- */
async function exists(p) { try { await access(p); return true; } catch { return false; } }
async function saveImage(slug, src) {
  const orig = originalImage(src);
  const name = createHash('sha1').update(orig).digest('hex').slice(0, 12) + '.webp';
  const dir = join(IMG, slug);
  const file = join(dir, name);
  await mkdir(dir, { recursive: true });
  if (!(await exists(file))) {
    const get = async (u) => {
      const res = await fetch(u);
      if (!res.ok) throw new Error(`${res.status} for ${u}`);
      return Buffer.from(await res.arrayBuffer());
    };
    const toWebp = (buf) => sharp(buf, { animated: true }).resize({ width: MAX_W, withoutEnlargement: true }).webp({ quality: 80 }).toFile(file);
    try {
      await toWebp(await get(orig));
    } catch (e) {
      // Formats sharp cannot decode here (HEIC from phones): let Substack's CDN transcode to PNG first.
      console.log(`  ${e.message.split('\n')[0]}; retrying through the Substack CDN`);
      await toWebp(await get(`https://substackcdn.com/image/fetch/w_${MAX_W},c_limit,f_png/${encodeURIComponent(orig)}`));
    }
    console.log('  image', `${slug}/${name}`);
  }
  const meta = await sharp(file).metadata();
  return { src: `/writing/${slug}/${name}`, width: meta.width, height: meta.pageHeight ?? meta.height };
}

/* ---------- sanitising ---------- */
const DROP_TAGS = new Set(['script', 'style', 'form', 'input', 'button', 'svg', 'noscript', 'label', 'select', 'textarea', 'link', 'meta', 'source', 'template']);
const DROP_CLASSES = ['subscription-widget-wrap-editor', 'subscription-widget-wrap', 'subscription-widget', 'captioned-button-wrap', 'button-wrapper', 'image-link-expand', 'share-dialog', 'post-ufi', 'hide-text', 'paywall-jump', 'subscribe-widget', 'install-substack-app-embed'];
const KEEP = new Set(['p', 'h2', 'h3', 'h4', 'strong', 'em', 'a', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'br', 'hr', 'figure', 'figcaption', 'img', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'sup', 'sub', 's', 'del', 'u', 'aside']);
const RENAME = { b: 'strong', i: 'em', strike: 's', h1: 'h2', h5: 'h4', h6: 'h4' };

async function clean(slug, html, postUrl) {
  const doc = parse(html);
  const images = [];
  const headings = [];
  const ids = new Set();
  const notes = [];
  const embeds = [];

  async function kids(n) { return (await Promise.all((n.children ?? []).map(node))).join(''); }

  async function image(n) {
    const img = find(n, (x) => x.name === 'img');
    if (!img) return '';
    const a = dataAttrs(img);
    const src = a.src ?? img.attributes.src;
    const alt = decode(img.attributes.alt || a.alt || '');
    const capNode = find(n, (x) => x.name === 'figcaption');
    const caption = capNode ? (await kids(capNode)).trim() : '';
    const saved = await saveImage(slug, src);
    images.push({ ...saved, alt });
    const wide = saved.width >= 1000 ? ' class="wide"' : '';
    return `<figure${wide}><img src="${saved.src}" alt="${escAttr(alt)}" width="${saved.width}" height="${saved.height}" loading="lazy" decoding="async">${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
  }

  function embedLink(label, href) {
    if (!href) return '';
    embeds.push({ label, href });
    return `<p class="embed"><a href="${escAttr(href)}">${esc(label)}</a></p>`;
  }

  async function node(n) {
    if (n.type === TEXT_NODE) {
      const t = esc(decode(n.value));
      let p = n.parent; while (p && p.name !== 'a') p = p.parent;
      // Bare URLs in his text become links; the words themselves are untouched.
      return p ? t : t.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)'"’”]/g, (u) => `<a href="${u}">${u}</a>`);
    }
    if (n.type !== ELEMENT_NODE) return '';
    const name = n.name.toLowerCase();
    if (DROP_TAGS.has(name) || DROP_CLASSES.some((c) => has(n, c))) return '';
    const comp = n.attributes['data-component-name'] ?? '';
    if (/Subscribe|Button|Share/.test(comp)) return '';

    if (has(n, 'captioned-image-container') || (name === 'figure' && find(n, (x) => x.name === 'img'))) return image(n);
    if (name === 'img') return image({ children: [n] });

    // Footnotes: Substack marks references with .footnote-anchor and bodies with div.footnote.
    if (has(n, 'footnote-anchor')) {
      const k = textOf(n).trim();
      return `<sup class="fn-ref"><a id="fnref-${escAttr(k)}" href="#fn-${escAttr(k)}" aria-describedby="footnotes-label">${esc(k)}</a></sup>`;
    }
    if (has(n, 'footnote')) {
      const num = find(n, (x) => has(x, 'footnote-number'));
      const body = find(n, (x) => has(x, 'footnote-content'));
      const k = num ? textOf(num).trim() : String(notes.length + 1);
      notes.push({ k, html: body ? (await kids(body)).trim() : '' });
      return '';
    }

    // Embeds become plain links.
    if (has(n, 'poll-embed')) return embedLink('A reader poll sits here in the original post on Substack.', postUrl);
    if (/youtube/i.test(cls(n).join(' ')) || /Youtube/i.test(comp)) { const a = dataAttrs(n); return embedLink('Video on YouTube', a.videoId ? `https://www.youtube.com/watch?v=${a.videoId}` : ''); }
    if (/tweet|twitter/i.test(cls(n).join(' ')) || /Twitter|Tweet/.test(comp)) { const a = dataAttrs(n); return embedLink(`Post on X${a.username ? ` by @${a.username}` : ''}`, a.url); }
    if (/embedded-post|digest-post-embed/.test(cls(n).join(' '))) { const a = dataAttrs(n); return embedLink(a.title ?? 'Linked post', cleanHref(a.url ?? a.canonical_url)); }
    if (name === 'iframe') return embedLink('Embedded content', cleanHref(n.attributes.src));
    if (/-embed$|-wrap$/.test(cls(n).find((c) => /-embed$|-wrap$/.test(c)) ?? '') && !find(n, (x) => x.name === 'p')) {
      const a = dataAttrs(n); if (a.url) return embedLink(a.title ?? a.url, cleanHref(a.url));
    }

    if (has(n, 'pullquote')) return `<blockquote class="pullquote">${await kids(n)}</blockquote>`;
    if (has(n, 'callout-block')) return `<aside class="callout">${await kids(n)}</aside>`;
    if (has(n, 'preformatted-block')) { const pre = find(n, (x) => x.name === 'pre'); return pre ? `<p class="pre">${await kids(pre)}</p>` : ''; }

    const t = RENAME[name] ?? name;
    const inner = await kids(n);
    if (!KEEP.has(t)) return inner; // div, span, picture, a.image-link, etc. unwrap

    if (t === 'br') return '<br>';
    if (t === 'hr') return '<hr>';
    if (t === 'p' && !inner.replace(/<br>|\s| /g, '')) return '';
    if (t === 'a') {
      const href = cleanHref(n.attributes.href);
      return href ? `<a href="${escAttr(href)}">${inner}</a>` : inner;
    }
    if (t === 'h2' || t === 'h3' || t === 'h4') {
      const text = textOf(n).replace(/\s+/g, ' ').trim();
      if (!text) return '';
      let id = idify(text); let i = 2; while (ids.has(id)) id = `${idify(text)}-${i++}`; ids.add(id);
      if (t !== 'h4') headings.push({ depth: +t[1], text, id });
      return `<${t} id="${id}">${inner}</${t}>`;
    }
    const keep = [];
    if ((t === 'td' || t === 'th') && n.attributes.colspan) keep.push(`colspan="${escAttr(n.attributes.colspan)}"`);
    if ((t === 'td' || t === 'th') && n.attributes.rowspan) keep.push(`rowspan="${escAttr(n.attributes.rowspan)}"`);
    if (t === 'ol' && n.attributes.start) keep.push(`start="${escAttr(n.attributes.start)}"`);
    if (t === 'table') return `<div class="table"><table>${inner}</table></div>`;
    return `<${t}${keep.length ? ' ' + keep.join(' ') : ''}>${inner}</${t}>`;
  }

  let body = await kids(doc);
  if (notes.length) {
    body += `<section class="footnotes" aria-labelledby="footnotes-label"><h2 id="footnotes-label">Notes</h2><ol>${notes
      .map((f) => `<li id="fn-${escAttr(f.k)}" value="${escAttr(f.k)}">${f.html}<a class="fn-back" href="#fnref-${escAttr(f.k)}" aria-label="Back to reference ${escAttr(f.k)}">Back to text</a></li>`)
      .join('')}</ol></section>`;
  }
  body = body.replace(/(<hr>\s*){2,}/g, '<hr>').replace(/^(\s*<hr>)+|(<hr>\s*)+$/g, '');
  return { body, images, headings, notes: notes.length, embeds };
}

function find(n, pred) {
  for (const c of n.children ?? []) {
    if (c.type === ELEMENT_NODE && pred(c)) return c;
    const r = find(c, pred);
    if (r) return r;
  }
  return null;
}

/* ---------- write ---------- */
let written = 0;
for (const it of items) {
  const slug = slugOf(it.url);
  console.log(slug);
  const { body, images, headings, notes, embeds } = await clean(slug, it.html, it.url);
  const text = decode(body.replace(/<section class="footnotes"[\s\S]*$/, '').replace(/<[^>]+>/g, ' '));
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;
  let cover = null;
  if (it.cover) {
    const orig = originalImage(it.cover);
    cover = images.find((im) => im.src.endsWith(createHash('sha1').update(orig).digest('hex').slice(0, 12) + '.webp')) ?? await saveImage(slug, it.cover);
  }
  const firstPara = (body.match(/<p>([\s\S]*?)<\/p>/g) ?? []).map((p) => decode(p.replace(/<[^>]+>/g, '')).trim()).filter((p) => p.length > 40);
  const entry = {
    title: it.title,
    subtitle: it.subtitle,
    date: it.date,
    url: it.url.replace(/\?.*$/, ''),
    slug,
    words,
    minutes: Math.max(1, Math.round(words / WPM)),
    opening: firstPara.slice(0, 2).join(' '),
    cover: cover ? { src: cover.src, width: cover.width, height: cover.height } : null,
    headings,
    footnotes: notes,
    embeds,
    images: images.length,
    html: body,
  };
  await writeFile(join(OUT, `${slug}.json`), JSON.stringify(entry, null, 2) + '\n');
  written++;
}
const kept = [...existing].filter((s) => !items.some((i) => slugOf(i.url) === s));
console.log(`\n${written} posts written to src/content/writing/.${kept.length ? ` Kept ${kept.length} not in this feed: ${kept.join(', ')}` : ''}`);
