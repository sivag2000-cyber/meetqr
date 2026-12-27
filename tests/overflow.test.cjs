const assert = require('node:assert/strict');
const test = require('node:test');
const { openPage } = require('./page-harness.cjs');

const ACTIONS = ['btn-save-profile', 'btn-dl-png', 'btn-dl-svg', 'btn-dl-vcf', 'btn-copy', 'btn-print'];
// 230 Tamil letters are 690 bytes, so they never fit in the 666 byte limit.
const TOO_LONG_NAME = 'அ'.repeat(230);

async function filledForm(format) {
  const page = openPage('index.html');
  const e = page.elements;
  await e.get('btn-sample').click();
  e.get('select-format').value = format;
  await e.get('select-format').dispatch('change');
  return page;
}

async function type(e, id, value) {
  e.get(id).value = value;
  await e.get(id).dispatch('input');
}

function assertReady(e) {
  for (const id of ACTIONS) assert.equal(e.get(id).disabled, false, id);
  assert.equal(e.get('qr-frame').classList.contains('has-qr'), true);
  assert.equal(e.get('blocked-reason').textContent, '');
}

async function assertBlocked({ elements: e, downloads }, reason) {
  for (const id of ACTIONS) assert.equal(e.get(id).disabled, true, id);
  assert.equal(e.get('qr-frame').classList.contains('has-qr'), false, 'the previous code is hidden');
  assert.match(e.get('qr-placeholder').textContent, reason);
  assert.match(e.get('blocked-reason').textContent, reason);
  assert.match(e.get('blocked-reason').textContent, /Save, download, copy and print stay off/);
  // Even if a click gets through, nothing is saved or downloaded.
  const saved = e.get('saved-list').children.length;
  for (const id of ACTIONS.slice(0, 5)) await e.get(id).click();
  assert.equal(e.get('saved-list').children.length, saved);
  assert.equal(downloads.length, 0);
}

for (const format of ['vcard', 'mecard', 'https', 'text', 'json']) {
  test(`${format}: details that don’t fit hide the old code and turn every action off`, async () => {
    const page = await filledForm(format);
    const e = page.elements;
    assertReady(e);
    await type(e, 'input-name', TOO_LONG_NAME);
    await assertBlocked(page, /don’t fit in one QR code/);
    await type(e, 'input-name', 'Asha Example');
    assertReady(e);
    assert.ok(e.get('payload-preview').textContent.includes('Asha Example') || format === 'https');
  });
}

test('details that become invalid hide the old code and turn every action off', async () => {
  const page = await filledForm('vcard');
  await type(page.elements, 'input-mobile', '12');
  await assertBlocked(page, /Fill in the 4 fields/);
});

test('an edited signed card is off until it is signed again', async () => {
  const page = await filledForm('signed');
  await assertBlocked(page, /aren’t signed yet/);
  await type(page.elements, 'input-name', 'Asha Example');
  await assertBlocked(page, /aren’t signed yet/);
});

test('Save works again once the details fit', async () => {
  const { elements: e } = await filledForm('vcard');
  await type(e, 'input-name', TOO_LONG_NAME);
  await type(e, 'input-name', 'Asha Example');
  await e.get('btn-save-profile').click();
  assert.equal(e.get('saved-list').children.length, 1);
  assertReady(e);
});
