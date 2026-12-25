const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const jsQR = require('jsqr');
const opentype = require('opentype.js');
const PDFLib = require('pdf-lib');

const root = path.resolve(__dirname, '..');
const visiting = {
  kind: 'visit', color: 'green', vName: 'Aarav Sharma', vRole: 'Product Designer', vOrg: 'Example Studio', vLine: 'Homes and small shops',
  vPhone: '+91 98765 43210', vTel: '+919876543210', vEmail: 'aarav@example.com', vWeb: 'www.example.com', vAddr: '12 Sample Road, Pune 411000', vWa: true,
};
const pass = {
  kind: 'id', color: 'maroon', iKind: 'staff', iOrg: 'Example Studio', iName: 'Aarav Sharma', iRole: 'Product Designer', iNo: 'ES-0042',
  iValid: '31 Mar 2028', iPhone: '+91 98765 43210', iTel: '+919876543210', iAddr: '12 Sample Road, Pune 411000', iExtra: 'Blood group O+',
};
const all = [
  ...['bold', 'clean', 'code'].map(vStyle => ({ ...visiting, vStyle })),
  ...['portrait', 'landscape'].map(iStyle => ({ ...pass, iStyle })),
];
let Cards;
let fonts;

test.before(async () => {
  globalThis.libphonenumber = require('libphonenumber-js/min');
  for (const file of ['contact.js', 'qr.js', 'cards.js']) await import(`../${file}`);
  Cards = globalThis.MeetQRCards;
  fonts = Object.fromEntries([400, 600, 800].map(weight =>
    [weight, opentype.parse(new Uint8Array(fs.readFileSync(path.join(root, `fonts/figtree-${weight}.ttf`))).buffer)]));
});

const points = d => [...d.matchAll(/[MLCQ]([^MLCQZ]+)/g)].flatMap(([, list]) => list.match(/-?\d*\.?\d+/g).map(Number));
const isRect = d => /^M[^MLCQZ]+(L[^MLCQZ]+){3}Z$/.test(d);

// Paints the code's rectangles, as drawn on the card, and reads it back.
function scan(card) {
  const code = [...card.front, ...card.back].filter(op => op.t === 'path').sort((a, b) => b.d.length - a.d.length)[0].d;
  const rects = code.split('Z').filter(Boolean).map(points);
  const [left, top] = [Math.min(...rects.map(r => r[0])) - 3, Math.min(...rects.map(r => r[1])) - 3];
  const [size, scale] = [460, 10];
  const image = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const [x1, y1, x2, , , y2] of rects) {
    for (let y = Math.round((y1 - top) * scale); y < Math.round((y2 - top) * scale); y++) {
      for (let x = Math.round((x1 - left) * scale); x < Math.round((x2 - left) * scale); x++) image.fill(0, (y * size + x) * 4, (y * size + x) * 4 + 3);
    }
  }
  return jsQR(image, size, size)?.data;
}

test('every layout keeps text inside the safe area and colour inside the bleed', () => {
  for (const details of all) {
    const card = Cards.build(details, fonts);
    const name = details.vStyle || details.iStyle;
    assert.deepEqual(card.warnings, [], name);
    for (const { t, d } of [...card.front, ...card.back]) {
      if (t !== 'path') continue;
      const margin = isRect(d) ? -Cards.BLEED : Cards.SAFE;
      const all = points(d);
      const xs = all.filter((_, i) => i % 2 === 0);
      const ys = all.filter((_, i) => i % 2 === 1);
      assert.ok(Math.min(...xs) >= margin - 0.01 && Math.max(...xs) <= card.w - margin + 0.01 &&
        Math.min(...ys) >= margin - 0.01 && Math.max(...ys) <= card.h - margin + 0.01, `${name}: ${d.slice(0, 60)}`);
    }
  }
});

test('the drawn codes scan to the contact on the card', () => {
  for (const details of all) {
    const card = Cards.build(details, fonts);
    assert.equal(scan(card), card.payload);
  }
  const { payload } = Cards.build(all[0], fonts);
  assert.match(payload, /TEL;TYPE=CELL:\+919876543210\r\nEMAIL:aarav@example\.com\r\nURL:https:\/\/www\.example\.com\/\r\nURL:https:\/\/wa\.me\/919876543210/);
});

test('an ID card code holds the office line and card number, and no private details', () => {
  const { payload } = Cards.build({ ...pass, iStyle: 'portrait' }, fonts);
  assert.match(payload, /TEL;TYPE=WORK:/);
  assert.match(payload, /NOTE:Staff no\. ES-0042/);
  assert.doesNotMatch(payload, /Blood|Sample Road|wa\.me/);
});

test('cards that would print badly are reported', () => {
  const warnings = changes => Cards.build({ ...all[0], ...changes }, fonts).warnings.join(' ');
  assert.match(warnings({ vName: 'आशा' }), /can’t print/);
  assert.match(warnings({ vEmail: `${'a'.repeat(60)}@example.com` }), /too long/);
  assert.match(warnings({ vLine: '', vAddr: '', vRole: 'Senior Interior Designer', vOrg: 'Example Studio and Partners, Interiors and Furniture', vWeb: 'www.example.com/designers/aarav-sharma-pune' }), /too dense/);
});

test('typed text never reaches the preview as markup', () => {
  const card = Cards.build({ ...all[0], vName: '<img src=x>' }, fonts);
  assert.doesNotMatch(Cards.svg(card, 'back', false, '<img src=x>'), /<img/);
});

test('PDFs have the finished size, bleed and sheet count a print shop expects', async () => {
  const mm = value => Math.round(value / 72 * 254) / 10;
  for (const details of all) {
    const card = Cards.build(details, fonts);
    const shop = await PDFLib.PDFDocument.load(await Cards.pdf(card, 'shop', 'Card', PDFLib));
    assert.equal(shop.getPageCount(), 2);
    const { width, height } = shop.getPage(0).getTrimBox();
    assert.deepEqual([mm(width), mm(height)], [card.w, card.h]);
    assert.deepEqual(Object.values(shop.getPage(1).getSize()).map(mm), [card.w + 6, card.h + 6]);
  }
  const count = details => Cards.sheet(Cards.build(details, fonts)).n;
  assert.deepEqual([count(all[0]), count(all[3]), count(all[4])], [8, 9, 8]);
});
