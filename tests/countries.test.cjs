const assert = require('node:assert/strict');
const test = require('node:test');
const { openPage, contactHash } = require('./page-harness.cjs');

async function payload(e) {
  e.get('select-format').value = 'https';
  await e.get('select-format').dispatch('change');
  return JSON.parse(Buffer.from(new URL(e.get('payload-preview').textContent).hash.slice(3), 'base64url'));
}

test('country selector lists country names and calling codes and defaults to India', () => {
  const { elements: e } = openPage('index.html');
  assert.ok(e.get('select-country'), 'country selector must exist');
  const choices = e.get('select-country').children;
  assert.ok(choices.length > 200);
  assert.ok(choices.some(option => option.value === 'IN' && option.textContent === 'India (+91)'));
  assert.ok(choices.some(option => option.value === 'GB' && option.textContent === 'United Kingdom (+44)'));
  assert.equal(e.get('select-country').value, 'IN');
  assert.equal(e.get('phone-code').textContent, '+91');
});

for (const [country, national, international] of [
  ['IN', '98765 43210', '+919876543210'],
  ['GB', '07400 123456', '+447400123456'],
  ['US', '(415) 555-2671', '+14155552671'],
  ['CA', '(416) 555-0123', '+14165550123'],
  ['AU', '0412 345 678', '+61412345678'],
  ['IT', '06 1234 5678', '+390612345678'],
  ['AE', '050 123 4567', '+971501234567'],
]) {
  test(`${country} selection converts a national number to the correct contact number`, async () => {
    const { elements: e, downloads } = openPage('index.html');
    assert.ok(e.get('select-country'), 'country selector must exist');
    await e.get('btn-sample').click();
    e.get('select-country').value = country;
    await e.get('select-country').dispatch('change');
    e.get('input-mobile').value = national;
    await e.get('input-mobile').dispatch('input');
    assert.equal(e.get('status-badge').textContent, 'QR Ready');
    assert.equal((await payload(e)).m, international);
    assert.equal(e.get('card-mobile').textContent, international);
    await e.get('btn-dl-vcf').click();
    assert.ok((await downloads[0].blob.text()).includes(`TEL;TYPE=CELL:${international}`));
    const recipient = openPage('card.html', contactHash({ m: (await payload(e)).m })).elements;
    assert.equal(recipient.get('btn-whatsapp').href, `https://wa.me/${international.slice(1)}`);
    assert.equal(recipient.get('r-mobile-link').href, `tel:${international}`);
  });
}

test('country selection does not double-prefix a full international number', async () => {
  const { elements: e } = openPage('index.html');
  assert.ok(e.get('select-country'), 'country selector must exist');
  await e.get('btn-sample').click();
  e.get('input-mobile').value = '+91 98765 43210';
  await e.get('input-mobile').dispatch('input');
  assert.equal((await payload(e)).m, '+919876543210');
});

test('full number from another country and impossible national length are rejected', async () => {
  const { elements: e } = openPage('index.html');
  assert.ok(e.get('select-country'), 'country selector must exist');
  await e.get('btn-sample').click();
  for (const invalid of ['+14155552671', '12345']) {
    e.get('input-mobile').value = invalid;
    await e.get('contact-form').dispatch('submit');
    assert.equal(e.get('btn-dl-png').disabled, true);
  }
});

test('saved profile restores country and national number without changing the contact', async () => {
  const { elements: e } = openPage('index.html');
  assert.ok(e.get('select-country'), 'country selector must exist');
  await e.get('btn-sample').click();
  e.get('select-country').value = 'GB';
  await e.get('select-country').dispatch('change');
  e.get('input-mobile').value = '07400 123456';
  await e.get('btn-save-profile').click();
  await e.get('btn-clear').click();
  assert.equal(e.get('select-country').value, 'IN');
  assert.equal(e.get('phone-code').textContent, '+91');
  e.get('select-format').value = 'https';
  await e.get('select-format').dispatch('change');
  const row = e.get('saved-list').children[0];
  const load = row.children[1].children.find(button => button.textContent === 'Load');
  await load.click();
  assert.equal(e.get('select-country').value, 'GB');
  assert.equal(e.get('phone-code').textContent, '+44');
  assert.equal((await payload(e)).m, '+447400123456');
  assert.equal(e.get('input-mobile').value, '7400123456');
});

test('legacy saved profile infers its country from the international number', async () => {
  const { elements: e } = openPage('index.html', '', [{
    uid: 'MEET-OLD1-TEST', name: 'Legacy Contact', mobile: '+14165550123',
    whatsapp: 'Legacy', linkedin: 'https://www.linkedin.com/in/legacy',
  }]);
  assert.ok(e.get('select-country'), 'country selector must exist');
  const load = e.get('saved-list').children[0].children[1].children.find(button => button.textContent === 'Load');
  await load.click();
  assert.equal(e.get('select-country').value, 'CA');
  assert.equal((await payload(e)).m, '+14165550123');
});
