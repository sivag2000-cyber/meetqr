const assert = require('node:assert/strict');
const test = require('node:test');
const jsQR = require('jsqr');
const { openPage, contactHash } = require('./page-harness.cjs');

function decode(qr) {
  const scale = 6;
  const size = (qr.size + 8) * scale;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) {
    if (!qr.modules[y][x]) continue;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const i = (((y + 4) * scale + dy) * size + (x + 4) * scale + dx) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
    }
  }
  return jsQR(pixels, size, size)?.data;
}

test('custom links work with an empty contact and preserve the exact HTTPS text', async () => {
  const { elements: e, context, downloads } = openPage('index.html');
  e.get('type-contact').checked = false;
  e.get('type-link').checked = true;
  await e.get('type-link').dispatch('change');
  const input = e.get('custom-url');
  assert.ok(input, 'custom format has a destination input');
  input.value = 'https://Example.org:443/Hello%2fWorld?ref=A+B&n=2#Top';
  await input.dispatch('input');
  const payload = e.get('payload-preview').textContent;
  assert.equal(decode(context.MeetQR.generate(payload)), input.value);
  assert.equal(e.get('destination-host').textContent, 'example.org');
  assert.equal(e.get('destination-host-row').hidden, false);
  assert.equal(e.get('input-uid').value, '');
  assert.equal(e.get('btn-dl-vcf').disabled, true);
  await e.get('btn-dl-vcf').click();
  assert.equal(downloads.length, 0);
  for (const bad of ['http://example.org', 'example.org', 'https:///foo', 'https://bad host', 'https://',
    'https://guest@example.org/', 'https://@example.org/', 'https://example.org/\u202Etest']) {
    input.value = bad;
    await input.dispatch('input');
    assert.equal(e.get('err-custom-url').textContent, 'Please enter a valid HTTPS link');
    assert.equal(e.get('btn-dl-png').disabled, true);
    assert.equal(e.get('payload-preview').textContent, '—');
    assert.equal(e.get('destination-host').textContent, '');
    assert.equal(e.get('destination-host-row').hidden, true);
  }
  input.value = 'https://example.org:8443/@team/नमस्ते?who=a@b';
  await input.dispatch('input');
  assert.equal(e.get('destination-host').textContent, 'example.org:8443');
  assert.equal(e.get('payload-preview').textContent, input.value);
});

for (const format of ['https', 'vcard', 'mecard', 'url', 'text', 'json']) {
  test(`${format} contact QR decodes to its original payload`, async () => {
    const { elements: e, context } = openPage('index.html');
    await e.get('btn-sample').click();
    e.get('select-format').value = format;
    await e.get('select-format').dispatch('change');
    const payload = e.get('payload-preview').textContent;
    assert.equal(e.get('status-badge').textContent, 'QR Ready');
    assert.equal(decode(context.MeetQR.generate(payload)), payload);
  });
}

for (const bad of ['https://linkedin.com.attacker.example/in/test',
  'https://notlinkedin.com/in/test', 'http://www.linkedin.com/in/test']) {
  test(`generator rejects invalid LinkedIn URL: ${bad}`, async () => {
    const { elements: e } = openPage('index.html');
    await e.get('btn-sample').click();
    e.get('input-linkedin').value = bad;
    await e.get('contact-form').dispatch('submit');
    assert.equal(e.get('btn-dl-png').disabled, true);
    assert.match(e.get('err-linkedin').textContent, /LinkedIn/);
  });
}

for (const bad of ['https://attacker.example/', 'javascript:alert(1)',
  'https://linkedin.com.attacker.example/in/test', 'https://www.linkedin.com/in/test\r\nTEL:12345678']) {
  test(`recipient rejects unsafe LinkedIn URL: ${JSON.stringify(bad)}`, () => {
    const { elements: e } = openPage('card.html', contactHash({ l: bad }));
    assert.equal(e.get('content-area').hidden, true);
    assert.equal(e.get('error-area').hidden, false);
  });
}

for (const bad of ['+12abc3456789', '+91+9876543210', '+0123456789', '+1234567890123456']) {
  test(`generator rejects malformed international phone: ${bad}`, async () => {
    const { elements: e } = openPage('index.html');
    await e.get('btn-sample').click();
    e.get('input-mobile').value = bad;
    await e.get('contact-form').dispatch('submit');
    assert.equal(e.get('btn-dl-png').disabled, true);
    assert.match(e.get('err-mobile').textContent, /country code/i);
  });
  test(`recipient rejects malformed international phone: ${bad}`, () => {
    const { elements: e } = openPage('card.html', contactHash({ m: bad }));
    assert.equal(e.get('content-area').hidden, true);
  });
}

test('recipient still requires an international number because it has no country selection', () => {
  const { elements: e } = openPage('card.html', contactHash({ m: '9876543210' }));
  assert.equal(e.get('content-area').hidden, true);
});

test('valid card retains contact details, correct WhatsApp target and vCard export', async () => {
  const { elements: e, downloads } = openPage('card.html', contactHash());
  assert.equal(e.get('content-area').hidden, false);
  assert.equal(e.get('r-name').textContent, 'Test Contact');
  assert.equal(e.get('btn-whatsapp').href, 'https://wa.me/919876543210');
  assert.equal(e.get('r-mobile-link').href, 'tel:+919876543210');
  await e.get('btn-save-contact').click();
  assert.equal(downloads.length, 1);
  const text = await downloads[0].blob.text();
  assert.match(text, /FN:Test Contact\r\n/);
  assert.match(text, /TEL;TYPE=CELL:\+919876543210/);
});

test('bare LinkedIn domain and formatted international phone remain supported', async () => {
  const { elements: e } = openPage('index.html');
  await e.get('btn-sample').click();
  e.get('input-linkedin').value = 'www.linkedin.com/in/test';
  if (e.has('select-country')) e.get('select-country').value = 'US';
  e.get('input-mobile').value = '+1 (415) 555-2671';
  e.get('select-format').value = 'https';
  await e.get('contact-form').dispatch('submit');
  assert.equal(e.get('status-badge').textContent, 'QR Ready');
  const data = JSON.parse(Buffer.from(new URL(e.get('payload-preview').textContent).hash.slice(3), 'base64url'));
  assert.equal(data.m, '+14155552671');
  assert.equal(data.l, 'https://www.linkedin.com/in/test');
});
