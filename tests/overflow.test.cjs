// Details that don't fit in a QR code: no old code, no exports, but Save works.
const assert = require('node:assert/strict');
const test = require('node:test');
const { openPage } = require('./page-harness.cjs');

const EXPORTS = ['btn-dl-png', 'btn-dl-svg', 'btn-dl-vcf', 'btn-copy', 'btn-print'];
// 400 Tamil letters are 1,200 bytes, over the limit in every format.
const LONG_NAME = 'அ'.repeat(400);
const rows = page => JSON.parse(page.storage.get('meetqr_saved_profiles_v1'));

async function type({ elements: e }, id, value) {
  e.get(id).value = value;
  await e.get(id).dispatch('input');
}
async function choose({ elements: e }, format) {
  e.get('select-format').value = format;
  await e.get('select-format').dispatch('change');
}
async function until(check) {
  for (let i = 0; i < 200 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(check(), 'timed out');
}
async function assertNoCode(page) {
  const { elements: e, downloads } = page;
  assert.equal(e.get('qr-frame').classList.contains('has-qr'), false, 'the previous code is hidden');
  assert.equal(e.get('payload-preview').textContent, '—');
  for (const id of EXPORTS) {
    assert.equal(e.get(id).disabled, true, id);
    if (id !== 'btn-print') await e.get(id).click();
  }
  assert.equal(downloads.length, 0);
}

test('the limit in capacity.js is the limit in qr.js', () => {
  const { context } = openPage('index.html');
  const { MAX_BYTES, fits } = context.MeetQRCapacity;
  context.MeetQR.generate('a'.repeat(MAX_BYTES));
  assert.throws(() => context.MeetQR.generate('a'.repeat(MAX_BYTES + 1)));
  assert.equal(fits('a'.repeat(MAX_BYTES)), true);
  assert.equal(fits('a'.repeat(MAX_BYTES + 1)), false);
  assert.equal(fits('அ'.repeat(MAX_BYTES / 3 + 1)), false, 'bytes, not letters');
});

for (const format of ['vcard', 'mecard', 'https', 'text', 'json']) {
  test(`${format}: too long hides the old code and its actions, and Save keeps the details`, async () => {
    const page = openPage('index.html');
    const { elements: e, context } = page;
    await e.get('btn-sample').click();
    await choose(page, format);
    assert.equal(e.get('btn-dl-png').disabled, false);
    await type(page, 'input-name', LONG_NAME);
    await assertNoCode(page);
    assert.match(e.get('qr-placeholder').textContent, /too long for one QR code/);
    assert.notEqual(e.get('btn-save-profile').disabled, true);
    await e.get('btn-save-profile').click();
    assert.equal(rows(page)[0].name, LONG_NAME);
    assert.equal(context.MeetQRCapacity.lengthProblem(rows(page)[0]), 'Too long to make a code');
    assert.equal(rows(page)[0].needsSignedCard, undefined);
    assert.match(e.get('toast-text').textContent, /marked in the list/);
    await type(page, 'input-name', 'Asha Example');
    assert.equal(e.get('btn-dl-png').disabled, false);
    assert.equal(e.get('qr-frame').classList.contains('has-qr'), true);
  });
}

for (const length of [100, 1500]) {
  test(`a signed card that is too long says so (${length} letters)`, async () => {
    const page = openPage('index.html');
    const { elements: e } = page;
    await e.get('btn-sample').click();
    await choose(page, 'signed');
    await type(page, 'input-name', 'அ'.repeat(length));
    await e.get('contact-form').dispatch('submit');
    await until(() => e.get('status-badge').textContent !== 'Signing…');
    assert.equal(e.get('status-badge').textContent, 'Too long');
    await assertNoCode(page);
    await e.get('btn-save-profile').click();
    assert.equal(rows(page).length, 1);
  });
}

test('an edited signed card hides the old code until it is signed again', async () => {
  const page = openPage('index.html');
  const { elements: e } = page;
  await e.get('btn-sample').click();
  await choose(page, 'signed');
  await e.get('contact-form').dispatch('submit');
  await until(() => e.get('status-badge').textContent === 'QR Ready');
  await type(page, 'input-name', 'Asha Example');
  await assertNoCode(page);
  assert.equal(e.get('badge-code').hidden, true);
  assert.match(e.get('qr-placeholder').textContent, /to sign this card/);
});

test('the meter follows the finished code and agrees with the visiting card', async () => {
  const page = openPage('index.html');
  const { elements: e, context } = page;
  assert.equal(e.get('meter').hidden, true);
  await type(page, 'input-name', 'Asha Example');
  await type(page, 'input-mobile', '98765 43210');
  assert.equal(e.get('meter-state').textContent, 'Fits');
  await type(page, 'input-name', 'அ'.repeat(12));
  assert.equal(e.get('meter-state').textContent, 'Fits');
  const states = [];
  for (let letters = 1; letters <= 400; letters++) {
    await type(page, 'input-name', 'அ'.repeat(letters));
    const state = e.get('meter-state').textContent;
    if (states.at(-1) !== state) states.push(state);
    if (e.get('btn-dl-png').disabled) continue;
    const { size } = context.MeetQR.generate(e.get('payload-preview').textContent);
    assert.equal(state === 'Too dense for this print size', 30 / (size + 8) < 0.4, `${size} squares`);
    assert.doesNotMatch(state + e.get('meter-note').textContent, /\d/);
  }
  assert.deepEqual(states, ['Fits', 'Almost full', 'Too dense for this print size', 'Too long to make a code']);
});

test('the comparison code shows only for signed cards, in four groups', async () => {
  const page = openPage('index.html');
  const { elements: e } = page;
  await e.get('btn-sample').click();
  assert.equal(e.get('comparison').hidden, true);
  await choose(page, 'signed');
  await e.get('contact-form').dispatch('submit');
  await until(() => e.get('status-badge').textContent === 'QR Ready');
  assert.equal(e.get('comparison').hidden, false);
  assert.match(e.get('badge-code').textContent, /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/);
  await choose(page, 'vcard');
  assert.equal(e.get('comparison').hidden, true);
});
