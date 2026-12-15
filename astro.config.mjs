import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';

// SITE_URL / BASE_PATH let the same build go to a root domain or a sub-path.
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://celestiq.github.io',
  base: process.env.BASE_PATH ?? '/',
  integrations: [preact()],
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
