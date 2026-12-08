import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// SITE / BASE: schmitech.fr at the root; override both to preview under a sub-path.
export default defineConfig({
  site: process.env.SITE ?? 'https://schmitech.fr',
  base: process.env.BASE ?? '/',
  trailingSlash: 'always',
  integrations: [sitemap()],
});
