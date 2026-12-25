import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import site from './site.json' with { type: 'json' };

const fill = (text: string) => text.replaceAll('%SITE_URL%', site.url);

// Search files that need the public address. They are written to the site root.
const files = ['robots.txt', 'sitemap.xml', 'llms.txt'];

// Puts the address from site.json into the pages and the search files.
export function sitePlugin(): Plugin {
  return {
    name: 'meetqr-site',
    transformIndexHtml: { order: 'pre', handler: fill },
    generateBundle() {
      for (const fileName of files) {
        const source = fill(readFileSync(new URL(fileName, import.meta.url), 'utf8'));
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}
