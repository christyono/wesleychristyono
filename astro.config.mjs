import { defineConfig } from 'astro/config';

// The deploy workflow sets both, so the site works at github.io/<repo>/ and at
// the custom domain without a code change.
export default defineConfig({
  site: process.env.SITE_ORIGIN || 'https://wesleychristyono.com',
  base: process.env.SITE_BASE || '/',
  trailingSlash: 'always',
});
