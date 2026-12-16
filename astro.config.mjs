import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import react from '@astrojs/react';
import keystatic from '@keystatic/astro';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// Im lokalen `astro dev` ohne Cloudflare-Workerd starten, damit Keystatic (local mode)
// direkt auf das lokale Dateisystem (src/content/, public/) schreiben kann.
const isLocalDev = process.argv.includes('dev') && process.env.CLOUDFLARE_DEV !== '1';

export default defineConfig({
  site: 'https://www.geschichtsverein.ch',
  output: 'static',
  adapter: isLocalDev
    ? undefined
    : cloudflare({
        imageService: 'compile',
      }),
  integrations: [react(), keystatic(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
