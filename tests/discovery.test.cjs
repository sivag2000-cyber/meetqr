const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { openPage, root } = require('./page-harness.cjs');

const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pages = { 'index.html': '/', 'visiting-card.html': '/visiting-card.html', 'id-card.html': '/id-card.html', 'guide.html': '/guide.html', 'contact-qr-types.html': '/contact-qr-types.html', 'privacy.html': '/privacy.html' };

test('every public page can be found, and shared contacts stay out of search', () => {
  const sitemap = read('site/sitemap.xml');
  const summary = read('site/llms.txt');
  const titles = new Set();
  for (const [file, url] of Object.entries(pages)) {
    const html = read(file);
    assert.ok(html.includes(`<link rel="canonical" href="%SITE_URL%${url}" />`), file);
    assert.equal(html.match(/<h1[ >]/g).length, 1, file);
    assert.match(html, /<meta name="description" content="[^"]{50,170}"/, file);
    assert.doesNotMatch(html, /noindex/, file);
    titles.add(html.match(/<title>(.+)<\/title>/)[1]);
    assert.ok(sitemap.includes(`<loc>%SITE_URL%${url}</loc>`), file);
    assert.ok(summary.includes(`(%SITE_URL%${url})`), file);
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(json);
  }
  assert.equal(titles.size, Object.keys(pages).length);
  assert.match(read('card.html'), /<meta name="robots" content="noindex, nofollow" \/>/);
  assert.doesNotMatch(sitemap + summary, /\/card\.html/);
});

test('the site address is set in one place', () => {
  const { url } = JSON.parse(read('site/site.json'));
  assert.ok(read('app.js').includes(`PRODUCTION_CARD_URL = '${url}/card.html'`));
  const host = new URL(url).host;
  for (const file of [...Object.keys(pages), 'card.html', 'site/robots.txt', 'site/sitemap.xml', 'site/llms.txt']) {
    assert.ok(!read(file).includes(host), file);
  }
});

test('published code sizes match the codes MeetQR makes', () => {
  const { context } = openPage('index.html');
  const { url } = JSON.parse(read('site/site.json'));
  const contact = { uid: 'MEET-ABCD-2345', name: 'Aarav Sharma', mobile: '+919876543210' };
  const steps = [
    {}, { whatsappLink: true },
    { title: 'Product Designer', company: 'Example Studio', email: 'aarav@example.com' },
    { website: 'https://www.example.com/', linkedin: 'https://www.linkedin.com/in/example-aarav-sharma' },
  ];
  const measured = steps.map(step => {
    Object.assign(contact, step);
    return ['vcard', 'mecard', 'https'].map(format => {
      const { size } = context.MeetQR.generate(context.MeetQRContact.buildPayload(contact, format, `${url}/card.html`));
      return `${size} squares`;
    });
  });
  const table = read('contact-qr-types.html').match(/<table id="size-table">[\s\S]*?<\/table>/)[0];
  const published = [...table.matchAll(/<tr><th scope="row">.*?<\/tr>/g)]
    .map(([row]) => [...row.matchAll(/<td>(.*?)<\/td>/g)].map(cell => cell[1]));
  assert.deepEqual(published, measured);
});

test('pages keep the agreed wording', () => {
  for (const file of [...Object.keys(pages), 'card.html', 'site/llms.txt', 'site/header.html', 'site/footer.html']) {
    const text = read(file);
    assert.doesNotMatch(text, /leaves your device|sent to (a|any|the)( MeetQR)? server|no server storage/i, file);
    assert.doesNotMatch(text, /\d ?cm\b|FAQPage|₹|letters left/, file);
  }
  const home = read('index.html');
  assert.ok(home.includes('<h1>Free contact QR code generator</h1>'));
  assert.ok(home.includes('Create a QR people can scan to save your contact</p>'));
  assert.ok(home.includes('MeetQR does not store card details on its server'));
  const app = JSON.parse(home.match(/ld\+json">([\s\S]*?)<\/script>/)[1])['@graph'].find(item => item['@type'] === 'SoftwareApplication');
  assert.equal(app.offers.price, '0');
  // Said once, where the code is explained.
  assert.equal(Object.keys(pages).map(read).join('').match(/neither the code nor a logo proves/g).length, 1);
});
