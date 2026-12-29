const assert = require('node:assert/strict');
const test = require('node:test');
const { openPage, contactHash } = require('./page-harness.cjs');

const full = {
  uid: 'MEET-TEST-1234', name: 'Aarav Kumar Sharma', mobile: '+919876543210', whatsappLink: true, whatsapp: 'Aarav S.',
  email: 'aarav@example.com', company: 'Rao, Shah; Co', title: 'Designer', website: 'https://example.com/a;b',
  linkedin: 'https://www.linkedin.com/in/aarav',
};

async function fill(e, values) {
  for (const [id, value] of Object.entries(values)) e.get(id).value = value;
  await e.get('contact-form').dispatch('submit');
}

test('contact and QR logic runs without a page', async () => {
  globalThis.libphonenumber = require('libphonenumber-js/min');
  await import('../contact.js');
  await import('../qr.js');
  const mobile = MeetQRContact.normalizePhone('98765 43210', 'IN');
  const payload = MeetQRContact.buildPayload({ name: 'Aarav', mobile }, 'vcard');
  assert.equal(payload, 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Aarav\r\nN:;Aarav;;;\r\nTEL;TYPE=CELL:+919876543210\r\nEND:VCARD');
  assert.match(MeetQR.renderToSVG(payload), /^<svg /);
});

test('vCard carries every field, escapes separators and leaves the ID out', () => {
  const { context } = openPage('index.html');
  assert.deepEqual(context.MeetQRContact.buildVCard(full).split('\r\n'), [
    'BEGIN:VCARD', 'VERSION:3.0', 'FN:Aarav Kumar Sharma', 'N:Kumar Sharma;Aarav;;;',
    'ORG:Rao\\, Shah\\; Co', 'TITLE:Designer', 'TEL;TYPE=CELL:+919876543210', 'EMAIL:aarav@example.com',
    'URL:https://example.com/a;b', 'URL:https://www.linkedin.com/in/aarav', 'URL:https://wa.me/919876543210',
    'NOTE:WhatsApp: Aarav S.', 'END:VCARD',
  ]);
  assert.equal(context.MeetQRContact.buildPayload(full, 'mecard'),
    'MECARD:N:Aarav Kumar Sharma;ORG:Rao\\, Shah\\; Co;TEL:+919876543210;EMAIL:aarav@example.com;' +
    'URL:https://example.com/a\\;b;URL:https://www.linkedin.com/in/aarav;URL:https://wa.me/919876543210;' +
    'NOTE:Designer | WhatsApp: Aarav S.;;');
});

test('a name and mobile number are enough for every format except LinkedIn only', async () => {
  const { elements: e } = openPage('index.html');
  await fill(e, { 'input-name': 'Meera', 'input-mobile': '98765 43210' });
  for (const format of ['vcard', 'https', 'mecard', 'text', 'json']) {
    e.get('select-format').value = format;
    await e.get('select-format').dispatch('change');
    assert.equal(e.get('status-badge').textContent, 'QR Ready', format);
    assert.doesNotMatch(e.get('payload-preview').textContent, /undefined|null|LinkedIn/, format);
  }
  await fill(e, { 'select-format': 'url' });
  assert.equal(e.get('btn-dl-png').disabled, true);
  assert.match(e.get('err-linkedin').textContent, /LinkedIn/);
});

test('invalid optional details block the QR and name the field', async () => {
  for (const [field, bad] of [['email', 'aarav@example'], ['email', 'a b@example.com'], ['website', 'javascript:alert(1)'],
    ['website', 'localhost'], ['website', 'https://user:pw@example.com'], ['company', 'A\r\nTEL:1']]) {
    const { elements: e } = openPage('index.html');
    await fill(e, { 'input-name': 'Meera', 'input-mobile': '98765 43210', [`input-${field}`]: bad });
    assert.equal(e.get('btn-dl-png').disabled, true, bad);
    assert.notEqual(e.get(`err-${field}`).textContent, '', bad);
  }
});

test('leaving a field reports only that field', async () => {
  const { elements: e } = openPage('index.html');
  e.get('input-email').value = 'nope';
  await e.get('input-email').dispatch('change');
  assert.notEqual(e.get('err-email').textContent, '');
  assert.equal(e.get('err-name').textContent, '');
  assert.equal(e.get('err-mobile').textContent, '');
});

test('the WhatsApp choice reaches the contact and the web card', async () => {
  const { elements: e } = openPage('index.html');
  await fill(e, { 'input-name': 'Meera', 'input-mobile': '98765 43210' });
  assert.match(e.get('payload-preview').textContent, /URL:https:\/\/wa\.me\/919876543210/);
  e.get('input-whatsapp-link').checked = false;
  await fill(e, { 'select-format': 'https' });
  const hash = new URL(e.get('payload-preview').textContent).hash;
  const card = openPage('card.html', hash).elements;
  assert.equal(card.get('content-area').hidden, false);
  assert.equal(card.get('btn-whatsapp').hidden, true);
  assert.equal(card.get('r-linkedin-link-row').hidden, true);
});

test('web card shows and saves the new fields, and rejects unsafe ones', async () => {
  const extra = { e: 'aarav@example.com', o: 'Example Studio', t: 'Designer', u: 'https://example.com/' };
  const { elements: e, downloads } = openPage('card.html', contactHash(extra));
  assert.equal(e.get('r-role').textContent, 'Designer, Example Studio');
  assert.equal(e.get('r-email-link').href, 'mailto:aarav@example.com');
  assert.equal(e.get('r-website-link').href, 'https://example.com/');
  await e.get('btn-save-contact').click();
  const text = await downloads[0].blob.text();
  assert.match(text, /ORG:Example Studio\r\nTITLE:Designer\r\n/);
  for (const bad of [{ u: 'javascript:alert(1)' }, { e: 'x@y' }, { o: 'A\r\nTEL:1' }, { t: 5 }]) {
    assert.equal(openPage('card.html', contactHash(bad)).elements.get('content-area').hidden, true, JSON.stringify(bad));
  }
});

test('the PNG export is print size with whole-pixel squares', () => {
  const { context } = openPage('index.html');
  for (const text of ['short', 'x'.repeat(600)]) {
    const canvas = { getContext: () => ({ fillRect() {} }) };
    const qr = context.MeetQR.renderToCanvas(canvas, text, { minSize: 1200, margin: 4 });
    assert.ok(canvas.width >= 1200 && canvas.width < 1400, String(canvas.width));
    assert.equal(canvas.width % (qr.size + 8), 0);
  }
});

const saved = count => Array.from({ length: count }, (_, i) => ({
  uid: `MEET-TEST-${i}`, name: `Person ${i}`, country: 'IN', mobile: '+919876543210', whatsapp: 'P', linkedin: '',
}));
const stored = storage => JSON.parse(storage.get('meetqr_saved_profiles_v1'));

test('saving never removes another profile', async () => {
  const eleventh = openPage('index.html', '', saved(10));
  await fill(eleventh.elements, { 'input-name': 'New', 'input-mobile': '98765 43210' });
  await eleventh.elements.get('btn-save-profile').click();
  assert.equal(stored(eleventh.storage).length, 11);

  const { elements: e, storage } = openPage('index.html', '', saved(100));
  await fill(e, { 'input-name': 'New', 'input-mobile': '98765 43210' });
  await e.get('btn-save-profile').click();
  assert.deepEqual(stored(storage), saved(100));
  assert.match(e.get('toast-text').textContent, /limit/);
  // Updating a contact that is already saved still works at the limit.
  await e.get('saved-list').children[50].children[1].children[0].click();
  await fill(e, { 'input-name': 'New', 'input-mobile': '98765 43210' });
  await e.get('btn-save-profile').click();
  assert.equal(stored(storage).length, 100);
  assert.equal(stored(storage)[0].name, 'New');
});

test('undo puts a deleted profile back where it was', async () => {
  const { elements: e, storage } = openPage('index.html', '', saved(3));
  const buttons = e.get('saved-list').children[1].children[1].children;
  await buttons.find(button => button.textContent === 'Delete').click();
  assert.equal(stored(storage).length, 2);
  assert.equal(e.get('toast-undo').hidden, false);
  await e.get('toast-undo').click();
  assert.deepEqual(stored(storage), saved(3));
  assert.equal(e.get('toast-undo').hidden, true);
});
