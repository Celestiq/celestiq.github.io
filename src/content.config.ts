import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/** Essays from The Civic Architect, written by scripts/fetch-writing.mjs. */
const writing = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/writing' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string().default(''),
    date: z.coerce.date(),
    url: z.url(),
    slug: z.string(),
    words: z.number(),
    minutes: z.number(),
    opening: z.string(),
    cover: z.object({ src: z.string(), width: z.number(), height: z.number() }).nullable(),
    headings: z.array(z.object({ depth: z.number(), text: z.string(), id: z.string() })),
    footnotes: z.number(),
    embeds: z.array(z.object({ label: z.string(), href: z.string() })),
    images: z.number(),
    html: z.string(),
  }),
});

export const collections = { writing };
