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
const dummy = { ...visiting, vRole: '', vOrg: '', vLine: '', vEmail: '', vWeb: '', vAddr: '' };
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
  for (const file of ['contact.js', 'qr.js', 'capacity.js', 'cards.js']) await import(`../${file}`);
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

// The outline of a group of shapes, in mm from the finished card's top left.
function bounds(ops) {
  const at = ops.flatMap(op => op.t === 'img' ? [op.x, op.y, op.x + op.w, op.y + op.h] : points(op.d));
  const [xs, ys] = [0, 1].map(axis => at.filter((_, i) => i % 2 === axis));
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
// Details as wide as each layout takes without a warning, so the text reaches its limits.
const widest = (key, vStyle) => {
  let best = visiting;
  for (let n = 1; n <= 80; n++) {
    const next = { ...visiting, [key]: key === 'vEmail' ? `${'m'.repeat(n)}@example.com` : 'M'.repeat(n) };
    if (Cards.build({ ...next, vStyle }, fonts).warnings.length) break;
    best = next;
  }
  return best;
};
const wideLogo = { src: 'data:image/png;base64,', w: 300, h: 100 };

test('a visiting card is 85.6 × 54 mm and keeps its text, logo and code 4.5 mm inside the cut edge', () => {
  for (const vStyle of ['bold', 'clean', 'code']) for (const logo of [null, wideLogo]) for (const details of [visiting, dummy,
    ...['vName', 'vRole', 'vOrg', 'vLine', 'vEmail', 'vAddr'].map(key => widest(key, vStyle))]) {
    const card = Cards.build({ ...details, vStyle, logo }, fonts);
    assert.deepEqual([card.w, card.h], [85.6, 54]);
    assert.deepEqual(card.warnings, []);
    for (const side of ['front', 'back']) for (const op of card[side]) {
      const box = bounds([op]);
      // Only colour that runs off the card may cross the safe line, and it must fill the whole bleed.
      if (box.x1 >= 0 && box.y1 >= 0 && box.x2 <= card.w && box.y2 <= card.h) {
        assert.ok(box.x1 >= 4.49 && box.y1 >= 4.49 && box.x2 <= card.w - 4.49 && box.y2 <= card.h - 4.49, `${vStyle} ${side} ${JSON.stringify(box)}`);
      } else {
        assert.ok(Math.abs(box.x2 - card.w - Cards.BLEED) < 0.001 && Math.abs(box.y2 - card.h - Cards.BLEED) < 0.001, `${vStyle} ${side} bleed`);
      }
    }
  }
});

test('the Colour front logo and name are centred together', () => {
  for (const changes of [{}, { vLine: '' }, { vOrg: '' }, { vOrg: 'Example Studio and Partners, Interiors' }, { logo: wideLogo }]) {
    const card = Cards.build({ ...visiting, vStyle: 'bold', ...changes }, fonts);
    const box = bounds(card.front.slice(1));
    assert.ok(Math.abs((box.x1 + box.x2) / 2 - card.w / 2) < 0.01, JSON.stringify(changes));
    assert.ok(Math.abs((box.y1 + box.y2) / 2 - card.h / 2) < 0.01, JSON.stringify(changes));
  }
});

test('a name, mobile and WhatsApp link give exactly these fields in this order', () => {
  assert.equal(Cards.build({ ...dummy, vStyle: 'bold' }, fonts).payload, [
    'BEGIN:VCARD', 'VERSION:3.0', 'FN:Aarav Sharma', 'N:Sharma;Aarav;;;', 'TEL;TYPE=CELL:+919876543210',
    'URL:https://wa.me/919876543210', 'END:VCARD'].join('\r\n'));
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

test('the backs on the A4 sheet land behind the fronts when it flips on the long edge', () => {
  for (const details of all) {
    const card = Cards.build(details, fonts);
    const { x, y, gap, cols, rows } = Cards.sheet(card);
    const lefts = Array.from({ length: cols }, (_, c) => x + c * (card.w + gap));
    const mirrored = lefts.map(left => 210 - left - card.w).reverse();
    lefts.forEach((left, c) => assert.ok(Math.abs(left - mirrored[c]) < 0.001));
    assert.ok(x - Cards.BLEED >= 0 && y - Cards.BLEED >= 0 && y + rows * card.h + (rows - 1) * gap + Cards.BLEED <= 297);
  }
});

// The longest details each form accepts.
const longVisit = { vName: 'N'.repeat(80), vRole: 'r'.repeat(80), vOrg: 'o'.repeat(80), vEmail: `${'e'.repeat(68)}@example.com`, vWeb: `www.example.com/${'w'.repeat(64)}` };
const longPass = { iName: 'N'.repeat(80), iRole: 'r'.repeat(80), iOrg: 'o'.repeat(80), iNo: '9'.repeat(80) };

test('a card whose code is too dense names the fields, and shortening them is enough', () => {
  const labels = { vName: 'the name', vRole: 'the job title', vOrg: 'the business name', vEmail: 'the email', vWeb: 'the website',
    iName: 'the name', iRole: 'the job title, class or role', iOrg: 'the organisation', iNo: 'the card number' };
  for (const details of all) {
    const long = details.kind === 'visit' ? longVisit : longPass;
    // Every field at its longest, then each field alone.
    for (const changes of [long, ...Object.entries(long).map(([key, value]) => ({ [key]: value }))]) {
      const card = { ...details, ...changes };
      const dense = Cards.build(card, fonts).warnings.find(text => /too dense/.test(text));
      if (!dense) continue;
      const named = Object.keys(long).filter(key => dense.includes(labels[key]));
      assert.ok(named.length, dense);
      const fixed = { ...card, ...Object.fromEntries(named.map(key => [key, card[key].slice(0, 1)])) };
      assert.doesNotMatch(Cards.build(fixed, fonts).warnings.join(' '), /too dense/, dense);
    }
  }
  const one = Cards.build({ ...all[0], vWeb: longVisit.vWeb }, fonts).warnings.find(text => /too dense/.test(text));
  assert.match(one, /Shorten the website\./);
});

test('a bigger code is promised only when the Big QR code layout prints without a warning', () => {
  const { fitsBigCode, cardWebsite } = globalThis.MeetQRCapacity;
  const { normalizeWebsite } = globalThis.MeetQRContact;
  const contact = { name: 'Aarav Sharma', mobile: '+919876543210', whatsappLink: true, company: '', title: '', email: '', website: '' };
  const seen = new Set();
  for (const [key, make] of [
    ['company', n => 'a'.repeat(n)], ['name', n => 'அ'.repeat(n)],
    ['website', n => normalizeWebsite(`http://www.example.com/${'a'.repeat(n)}/`)],
  ]) for (let n = 1; n <= 640; n++) {
    const data = { ...contact, [key]: make(n) };
    const vWeb = cardWebsite(data.website);
    const card = Cards.build({ kind: 'visit', color: 'green', vStyle: 'code', vName: data.name, vOrg: data.company, vRole: '',
      vLine: '', vPhone: data.mobile, vTel: data.mobile, vEmail: '', vWeb, vAddr: '', vWa: true }, fonts);
    const clear = !/too dense|too much text/.test(card.warnings.join(' '));
    assert.equal(fitsBigCode(data), clear, `${key}, ${n} letters`);
    seen.add(clear);
  }
  assert.equal(seen.size, 2);
});

test('a missing code is explained in its own place, without the words Scan to save', () => {
  for (const details of all) {
    const visit = details.kind === 'visit';
    const cases = [
      { [visit ? 'vTel' : 'iTel']: '' },
      visit ? { vName: 'அ'.repeat(80), vOrg: 'அ'.repeat(80) } : { iName: 'அ'.repeat(80), iOrg: 'அ'.repeat(80) },
    ];
    const label = details.vStyle || details.iStyle;
    const whole = Cards.build(details, fonts);
    for (const changes of cases) {
      const card = Cards.build({ ...details, ...changes }, fonts);
      const ops = [...card.front, ...card.back];
      assert.equal(ops.filter(op => op.c?.hex === '#000000').length, 0, `${label}: no code is drawn`);
      const alert = ops.filter(op => op.c?.hex === '#a3123a');
      assert.equal(alert.length, 1, `${label}: the failure is drawn on the card`);
      const panel = [...ops].reverse().find(op => op.t === 'path' && op.c.hex === '#ffffff' && isRect(op.d));
      const [px, py] = [0, 1].map(axis => points(panel.d).filter((_, i) => i % 2 === axis));
      const [ax, ay] = [0, 1].map(axis => points(alert[0].d).filter((_, i) => i % 2 === axis));
      assert.ok(Math.min(...ax) > Math.min(...px) && Math.max(...ax) < Math.max(...px) &&
        Math.min(...ay) > Math.min(...py) && Math.max(...ay) < Math.max(...py), `${label}: inside the code area`);
    }
    assert.equal([...whole.front, ...whole.back].filter(op => op.c?.hex === '#000000').length, 1, `${label}: one black code`);
  }
});

test('the reason lists the details that are missing, in the form’s order', () => {
  const reason = details => Cards.missing({ ...details });
  assert.equal(reason({ ...visiting, vPhone: '' }), 'Add a mobile number.');
  assert.equal(reason({ ...visiting, vName: '' }), 'Add a name.');
  assert.equal(reason({ ...visiting, vName: '', vPhone: '' }), 'Add a name and a mobile number.');
  assert.equal(reason({ ...pass, iOrg: '', iNo: '', iPhone: '' }), 'Add the organisation, a card number and the office phone.');
  assert.equal(reason({ ...pass, iOrg: '', iName: '', iNo: '', iPhone: '' }), 'Add the organisation, a name, a card number and the office phone.');
  assert.equal(reason(visiting), '');
  // The list follows the forms.
  for (const [page, keys] of [['visiting-card.html', ['vName', 'vPhone']], ['id-card.html', ['iOrg', 'iName', 'iNo', 'iPhone']]]) {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    const required = [...html.matchAll(/<(?:input|select)[^>]*\bid="(\w+)"[^>]*\brequired\b/g)].map(match => match[1]);
    assert.deepEqual(required, keys, page);
  }
});
