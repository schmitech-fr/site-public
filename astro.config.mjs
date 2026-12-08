import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// SITE / BASE: until schmitech.fr is wired, Pages serves under /site-public/.
export default defineConfig({
  site: process.env.SITE ?? 'https://schmitech.fr',
  base: process.env.BASE ?? '/',
  trailingSlash: 'always',
  integrations: [sitemap()],
});
