import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';
import { sitePlugin } from './site/plugin';
import deployment from './vercel.json' with { type: 'json' };

export default defineConfig({
  plugins: [sitePlugin(), react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  base: './',
  preview: { headers: Object.fromEntries(deployment.headers[0].headers.map(({ key, value }) => [key, value])) },
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        card: fileURLToPath(new URL('./card.html', import.meta.url)),
        privacy: fileURLToPath(new URL('./privacy.html', import.meta.url)),
        types: fileURLToPath(new URL('./contact-qr-types.html', import.meta.url)),
        visiting: fileURLToPath(new URL('./visiting-card.html', import.meta.url)),
        id: fileURLToPath(new URL('./id-card.html', import.meta.url)),
        team: fileURLToPath(new URL('./team-cards.html', import.meta.url)),
        pricing: fileURLToPath(new URL('./pricing.html', import.meta.url)),
        guide: fileURLToPath(new URL('./guide.html', import.meta.url)),
      },
    },
  },
});
