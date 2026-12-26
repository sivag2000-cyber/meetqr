const assert = require('node:assert/strict');
const test = require('node:test');
const { openPage, contactHash } = require('./page-harness.cjs');

test('HTTPS startup and Load Sample both default to offline vCard', async () => {
  const { elements: e } = openPage('index.html');
  assert.equal(e.get('select-format').value, 'vcard');
  e.get('select-format').value = 'https';
  await e.get('btn-sample').click();
  assert.equal(e.get('select-format').value, 'vcard');
  assert.match(e.get('payload-preview').textContent, /^BEGIN:VCARD\r\n/);
});

test('Clear empties the contact and ID, preserves saved profiles, and creates a fresh ID on reuse', async () => {
  const { elements: e } = openPage('index.html');
  await e.get('btn-sample').click();
  const previousId = e.get('input-uid').value;
  await e.get('btn-save-profile').click();
  await e.get('btn-clear').click();
  for (const id of ['input-name', 'input-mobile', 'input-whatsapp', 'input-linkedin', 'input-email',
    'input-company', 'input-title', 'input-website', 'input-uid']) {
    assert.equal(e.get(id).value, '', id);
  }
  assert.equal(e.get('btn-dl-png').disabled, true);
  assert.equal(e.get('card-uid-pill').textContent, 'ID: —');
  assert.equal(e.get('saved-list').children.length, 1);
  e.get('input-name').value = 'New Contact';
  e.get('input-mobile').value = '98765 43210';
  e.get('input-whatsapp').value = 'New';
  e.get('input-linkedin').value = 'https://www.linkedin.com/in/new';
  await e.get('contact-form').dispatch('submit');
  assert.match(e.get('input-uid').value, /^MEET-\w{4}-\w{4}$/);
  assert.notEqual(e.get('input-uid').value, previousId);
  assert.equal(e.get('btn-dl-png').disabled, false);
  await e.get('btn-save-profile').click();
  assert.equal(e.get('saved-list').children.length, 2);
});

test('a fresh form has no ID until valid data or the explicit New ID action', async () => {
  const { elements: e } = openPage('index.html');
  assert.equal(e.get('input-uid').value, '');
  await e.get('btn-regen-uid').click();
  assert.match(e.get('input-uid').value, /^MEET-\w{4}-\w{4}$/);
});

test('recipient initially hides incomplete contact content behind a loading state', () => {
  const { elements: e } = openPage('card.html', contactHash(), [], false);
  assert.equal(e.get('card-container').hidden, true);
  assert.ok(e.get('card-loading'));
  assert.equal(e.get('card-loading').hidden, false);
});

for (const [label, hash, invalid] of [['valid', contactHash(), false], ['invalid', '#d=invalid', true]]) {
  test(`${label} recipient resolves loading to the complete card or error`, () => {
    const { elements: e } = openPage('card.html', hash);
    assert.ok(e.get('card-loading'));
    assert.equal(e.get('card-loading').hidden, true);
    assert.equal(e.get('card-container').hidden, false);
    assert.equal(e.get('content-area').hidden, invalid);
    assert.equal(e.get('error-area').hidden, !invalid);
  });
}
