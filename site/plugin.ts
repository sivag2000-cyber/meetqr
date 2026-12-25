import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import site from './site.json' with { type: 'json' };

const fill = (text: string) => text.replaceAll('%SITE_URL%', site.url);

const part = (name: string) => readFileSync(new URL(`${name}.html`, import.meta.url), 'utf8').trim();

// Pages share one header and footer. The current page's link is marked in both.
const layout = (html: string, path: string) => html
  .replace(/<!-- site:(header|footer) -->/g, (_, name: string) => part(name)
    .replaceAll(`<a href="${path === '/index.html' ? '/' : path}">`, match => match.replace('>', ' aria-current="page">')));

// Search files that need the public address. They are written to the site root.
const files = ['robots.txt', 'sitemap.xml', 'llms.txt'];

// Puts the address from site.json into the pages and the search files, and the
// shared header and footer into the pages.
export function sitePlugin(): Plugin {
  return {
    name: 'meetqr-site',
    transformIndexHtml: { order: 'pre', handler: (html, { path }) => fill(layout(html, path)) },
    generateBundle() {
      for (const fileName of files) {
        const source = fill(readFileSync(new URL(fileName, import.meta.url), 'utf8'));
        this.emitFile({ type: 'asset', fileName, source });
      }
    },
  };
}
