// Saving, editing, backing up and restoring contacts that have signed links.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage } = require('./page-harness.cjs');

const load = async () => ({ ...await import('../backup.js'), ...await import('../signing.js') });
const KEY = 'meetqr_saved_profiles_v1';
const rows = page => JSON.parse(page.storage.get(KEY));

// Enough of IndexedDB for signing.js to store its keys.
const keys = new Map();
globalThis.indexedDB = {
  open() {
    const request = {};
    const db = {
      close() {},
      transaction() {
        const tx = { objectStore: () => ({
          get(id) { const get = { result: keys.get(id) }; queueMicrotask(() => { get.onsuccess(); tx.oncomplete(); }); return get; },
          add(value, id) { keys.set(id, value); },
        }) };
        return tx;
      },
    };
    queueMicrotask(() => { request.result = db; request.onsuccess(); });
    return request;
  },
};

const contact = (extra = {}) => ({
  uid: 'MEET-TEST-0001', name: 'Asha', country: 'IN', mobile: '+919876543210', whatsappLink: true, whatsapp: '',
  email: '', company: '', title: '', website: '', linkedin: '', ...extra,
});
async function signedContact(extra) {
  const { sign, createKey } = await load();
  const data = contact(extra);
  return { ...data, signedLink: 'https://meetqr.test/card.html' + (await sign(data, await createKey())).hash };
}
async function type(page, values) {
  for (const [id, value] of Object.entries(values)) {
    page.elements.get(id).value = value;
    await page.elements.get(id).dispatch('input');
  }
}
const loadRow = (page, index) => page.elements.get('saved-list').children[index].children[1].children[0].click();
const save = page => page.elements.get('btn-save-profile').click();
async function until(check) {
  for (let i = 0; i < 200 && !check(); i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.ok(check(), 'timed out');
}
async function generateSigned(page) {
  const e = page.elements;
  e.get('select-format').value = 'signed';
  await e.get('select-format').dispatch('change');
  await e.get('contact-form').dispatch('submit');
  await until(() => e.get('status-badge').textContent === 'QR Ready');
}

test('bug 1: two people saved in one session are two contacts', async () => {
  const { verify } = await load();
  const page = openPage('index.html');
  await type(page, { 'input-name': 'Asha', 'input-mobile': '98765 43210' });
  await generateSigned(page);
  const link = page.elements.get('payload-preview').textContent;
  await save(page);
  await type(page, { 'input-name': 'Bala', 'input-mobile': '91234 56789' });
  await save(page);

  const saved = rows(page);
  assert.deepEqual(saved.map(({ name, mobile }) => [name, mobile]), [['Bala', '+919123456789'], ['Asha', '+919876543210']]);
  assert.notEqual(saved[0].uid, saved[1].uid);
  assert.equal(saved[0].signedLink, undefined);
  assert.equal(saved[1].signedLink, link);
  assert.equal((await verify(new URL(link).hash)).contact.id, saved[1].uid);
});

test('bug 2: changing a signed detail removes the old link, and the backup has none', async () => {
  const { createBackup, readBackup, applyRestore } = await load();
  const page = openPage('index.html', '', [await signedContact()]);
  await loadRow(page, 0);
  await type(page, { 'input-mobile': '91234 56789' });
  await save(page);

  const [row, ...others] = rows(page);
  assert.equal(others.length, 0);
  assert.equal(row.mobile, '+919123456789');
  assert.equal(row.signedLink, undefined);
  assert.equal(row.needsSignedCard, true);

  const restored = await applyRestore([], await readBackup((await createBackup([row])).text));
  assert.deepEqual(restored, [row]);
});

test('bug 3: a restored contact does not take a local link that holds other details', async () => {
  const { applyRestore } = await load();
  const local = await signedContact();
  const [row] = await applyRestore([local], [contact({ mobile: '+919123456789' })]);
  assert.equal(row.mobile, '+919123456789');
  assert.equal(row.signedLink, undefined);
  assert.equal(row.needsSignedCard, true);
});
