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

test('an opened contact is updated in place, and Update ends when it is saved', async () => {
  const local = await signedContact();
  const page = openPage('index.html', '', [local]);
  const button = page.elements.get('btn-save-profile');
  await loadRow(page, 0);
  assert.equal(button.textContent, 'Update');
  // Saving without a change keeps the exact link and adds no flag.
  await save(page);
  assert.deepEqual(rows(page), [local]);
  assert.notEqual(button.textContent, 'Update');
  assert.equal(page.elements.get('input-uid').value, '');
  await save(page);
  assert.equal(rows(page).length, 1, 'saving the same details again adds nothing');
  await type(page, { 'input-name': 'Bala' });
  await save(page);
  assert.deepEqual(rows(page).map(({ name }) => name), ['Bala', 'Asha']);
});

test('the comparison code goes when the link goes', async () => {
  const page = openPage('index.html', '', [await signedContact()]);
  const e = page.elements;
  const code = e.get('badge-code');
  await loadRow(page, 0);
  e.get('select-format').value = 'signed';
  await e.get('select-format').dispatch('change');
  await until(() => !code.hidden);
  await type(page, { 'input-mobile': '91234 56789' });
  await save(page);
  assert.equal(code.hidden, true);
  assert.equal(code.textContent, '');
  await loadRow(page, 0);
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(code.hidden, true);
  assert.equal(e.get('status-badge').textContent, 'Ready to sign');
  // Generating a new card clears the flag.
  await e.get('contact-form').dispatch('submit');
  await until(() => rows(page)[0].signedLink);
  assert.equal(rows(page)[0].needsSignedCard, undefined);
});

test('every signed field is compared, and only signed fields are', async () => {
  const { SIGNED_FIELDS } = await load();
  const { withCheckedLink } = await import('../signed-link.js');
  const local = await signedContact({ email: 'a@example.com', linkedin: 'https://www.linkedin.com/in/asha' });
  assert.equal(await withCheckedLink(local), local);
  for (const key of Object.keys(SIGNED_FIELDS).filter(name => name !== 'date')) {
    const { signedLink, ...rest } = { ...local, [key]: key === 'whatsappLink' ? false : 'changed' };
    assert.deepEqual(await withCheckedLink({ ...rest, signedLink }), { ...rest, needsSignedCard: true }, key);
  }
  assert.equal((await withCheckedLink({ ...local, country: 'NP' })).signedLink, local.signedLink);

  // Older links cover six fields, so later details don't affect them.
  const { createKey } = await load();
  const pair = await createKey();
  const encode = bytes => Buffer.from(bytes).toString('base64url');
  const fields = ['MEET-TEST-0001', 'Asha', '+919876543210', 'A', 'https://www.linkedin.com/in/asha', '2026-01-31'];
  const message = `#s1=${encode(JSON.stringify(fields))}.${encode(await crypto.subtle.exportKey('raw', pair.publicKey))}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, Buffer.from('MeetQR' + message));
  const old = contact({ whatsapp: 'A', linkedin: fields[4], signedLink: `https://meetqr.test/card.html${message}.${encode(signature)}` });
  for (const change of [{ title: 'Manager' }, { email: 'b@example.com' }, { whatsappLink: false }]) {
    assert.equal((await withCheckedLink({ ...old, ...change })).signedLink, old.signedLink);
  }
  assert.equal((await withCheckedLink({ ...old, linkedin: '' })).signedLink, undefined);
});

test('a backup made before this check drops a stale link and keeps the contact', async () => {
  const { createHash } = require('node:crypto');
  const { readBackup, createBackup } = await load();
  const stale = { ...await signedContact(), mobile: '+919123456789' };
  const contacts = [stale];
  const [restored] = await readBackup(JSON.stringify({ app: 'MeetQR', kind: 'contacts-backup', version: 1, contacts,
    checksum: createHash('sha256').update(JSON.stringify(contacts)).digest('hex') }));
  const { signedLink, ...plain } = stale;
  assert.deepEqual(restored, { ...plain, needsSignedCard: true });
  const { dropped, text } = await createBackup([stale]);
  assert.equal(dropped, 1);
  assert.doesNotMatch(text, /signedLink/);
});

test('the stored international number round-trips exactly', async () => {
  const { createBackup, readBackup, applyRestore } = await load();
  for (const typed of ['98765 43210', '098765 43210', '+91 98765-43210']) {
    const page = openPage('index.html');
    await type(page, { 'input-name': 'Asha', 'input-mobile': typed });
    await save(page);
    assert.equal(rows(page)[0].mobile, '+919876543210');
    const restored = await applyRestore([], await readBackup((await createBackup(rows(page))).text));
    assert.deepEqual(restored, rows(page));
  }
});

const EXPORTS = ['btn-dl-png', 'btn-dl-svg', 'btn-dl-vcf', 'btn-print'];
function assertCardShown(page, row) {
  const e = page.elements;
  assert.ok(e.get('qr-frame').classList.contains('has-qr'));
  for (const id of EXPORTS) assert.equal(e.get(id).disabled, false, id);
  assert.equal(e.get('card-name').textContent, row.name);
  assert.equal(e.get('card-mobile').textContent, row.mobile);
  assert.equal(e.get('card-uid-pill').textContent, `ID: ${row.uid}`);
}

test('the card and its downloads stay after Save, and match the saved row', async () => {
  const page = openPage('index.html');
  const e = page.elements;
  await type(page, { 'input-name': 'Asha', 'input-mobile': '98765 43210' });
  await save(page);
  assertCardShown(page, rows(page)[0]);
  assert.match(e.get('payload-preview').textContent, /TEL;TYPE=CELL:\+919876543210/);

  await type(page, { 'input-name': 'Bala', 'input-mobile': '91234 56789' });
  await generateSigned(page);
  const code = e.get('badge-code').textContent;
  await save(page);
  const [row] = rows(page);
  assertCardShown(page, row);
  assert.equal(e.get('payload-preview').textContent, row.signedLink);
  assert.equal(e.get('badge-code').hidden, false);
  assert.equal(e.get('badge-code').textContent, code);
  assert.equal(e.get('input-uid').value, '');
  const { downloads } = page;
  await e.get('btn-dl-vcf').click();
  assert.match(await downloads.at(-1).blob.text(), /FN:Bala/);

  // Saving again adds nothing, and the next person is still a new contact.
  await save(page);
  assert.equal(rows(page).length, 2);
  await type(page, { 'input-name': 'Chitra' });
  await save(page);
  assert.deepEqual(rows(page).map(({ name }) => name), ['Chitra', 'Bala', 'Asha']);
  assert.equal(rows(page)[0].signedLink, undefined);
  assert.equal(rows(page)[1].signedLink, row.signedLink);
});

test('deleting the contact whose signed card is still showing removes the card and code', async () => {
  const page = openPage('index.html');
  await type(page, { 'input-name': 'Asha', 'input-mobile': '98765 43210' });
  await generateSigned(page);
  await save(page);
  await page.elements.get('saved-list').children[0].children[1].children[1].click();
  assert.equal(page.elements.get('badge-code').hidden, true);
  assert.equal(page.elements.get('btn-dl-png').disabled, true);
});

async function backUp(page) {
  const count = page.downloads.length;
  await page.elements.get('btn-backup').click();
  assert.equal(page.downloads.length, count + 1);
  return page.downloads.at(-1).blob.text();
}
// Stands in for src/buttons.tsx, which the restore preview needs.
function addButtons(page) {
  page.context.MeetQRButtons = {
    setDisabled(button, disabled) { button.disabled = disabled; },
    setLabel(button, label) { button.textContent = label; },
    disposeWithin() {},
    create(label, style, onClick) {
      const button = page.context.document.createElement('button');
      button.addEventListener('click', onClick);
      return button;
    },
  };
}
async function restore(page, text) {
  const e = page.elements;
  addButtons(page);
  e.get('backup-file').files = [{ size: text.length, text: async () => text }];
  await e.get('backup-file').dispatch('change');
  assert.equal(e.get('restore-dialog').open, true, e.get('backup-status').textContent);
  await e.get('btn-restore-confirm').click();
  return e.get('backup-status').textContent;
}

test('opening the page flags a stale link without deleting it, and never offers it', async () => {
  const good = await signedContact({ uid: 'MEET-TEST-0002', name: 'Bala' });
  const stale = { ...await signedContact(), mobile: '+919123456789' };
  const page = openPage('index.html', '', [good, stale]);
  const e = page.elements;
  await until(() => rows(page)[1].needsSignedCard);
  assert.deepEqual(rows(page), [good, { ...stale, needsSignedCard: true }]);

  await loadRow(page, 1);
  assert.doesNotMatch(e.get('toast-text').textContent, /signed link/);
  e.get('select-format').value = 'signed';
  await e.get('select-format').dispatch('change');
  // Even with the details the old link holds, the flagged link is not shown.
  await type(page, { 'input-mobile': '98765 43210' });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(e.get('badge-code').hidden, true);
  assert.equal(e.get('status-badge').textContent, 'Ready to sign');

  const file = JSON.parse(await backUp(page));
  const { signedLink, ...plain } = stale;
  assert.deepEqual(file.contacts, [good, { ...plain, needsSignedCard: true }]);
});

test('a flagged row can take the matching link from a backup', async () => {
  const { planRestore } = await load();
  const stale = { ...await signedContact(), mobile: '+919123456789', needsSignedCard: true };
  const fresh = await signedContact({ mobile: '+919123456789' });
  assert.equal(planRestore([stale], [fresh])[0].status, 'link');
});

test('the restore message mentions links only when one was dropped', async () => {
  const plain = [contact(), contact({ uid: 'MEET-TEST-0002', name: 'Bala' })];
  const none = await restore(openPage('index.html'), await backUp(openPage('index.html', '', plain)));
  assert.equal(none, 'Restored 2 contacts.');

  const kept = [await signedContact(), plain[1]];
  assert.equal(await restore(openPage('index.html'), await backUp(openPage('index.html', '', kept))), 'Restored 2 contacts.');

  const stale = [{ ...await signedContact(), mobile: '+919123456789' }, plain[1]];
  const one = await restore(openPage('index.html'), await backUp(openPage('index.html', '', stale)));
  assert.match(one, /^Restored 2 contacts, 1 without a signed link/);
});

const dialogOpen = page => page.elements.get('same-person-dialog')?.open === true;
const choose = (page, button) => page.elements.get(`btn-same-person-${button}`).click();
const duplicates = page => [...page.context.MeetQRContact.findDuplicates(rows(page))].sort();
async function savedAsha(page) {
  await type(page, { 'input-name': 'Asha', 'input-mobile': '98765 43210' });
  await save(page);
  return rows(page)[0];
}

test('a signed card made after Save belongs to the saved contact when nothing differs', async () => {
  const page = openPage('index.html');
  const { uid } = await savedAsha(page);
  await generateSigned(page);
  await save(page);
  const [row, ...others] = rows(page);
  assert.equal(others.length, 0);
  assert.equal(row.uid, uid);
  assert.equal(row.signedLink, page.elements.get('payload-preview').textContent);
  // Generating again keeps the same link.
  await page.elements.get('contact-form').dispatch('submit');
  await until(() => page.elements.get('status-badge').textContent === 'QR Ready');
  await save(page);
  assert.deepEqual(rows(page), [row]);
});

test('saving a name and number that exist asks first, and Update replaces the row', async () => {
  const page = openPage('index.html');
  const before = await savedAsha(page);
  // Case, spaces and the way the number is typed don't make another person.
  await type(page, { 'input-name': ' asha ', 'input-mobile': '098765 43210', 'input-title': 'Manager' });
  await save(page);
  assert.deepEqual(rows(page), [before], 'nothing is added or changed yet');
  assert.equal(dialogOpen(page), true);
  assert.match(page.elements.get('same-person-saved').textContent, new RegExp(before.uid));
  await choose(page, 'cancel');
  assert.deepEqual(rows(page), [before]);

  await save(page);
  await choose(page, 'update');
  assert.equal(dialogOpen(page), false);
  assert.deepEqual(rows(page).map(({ uid, title }) => [uid, title]), [[before.uid, 'Manager']]);
  assert.deepEqual(duplicates(page), []);
});

test('Save as a second card adds a row, and both are possible duplicates', async () => {
  const page = openPage('index.html');
  const before = await savedAsha(page);
  await type(page, { 'input-title': 'Manager' });
  await generateSigned(page);
  const link = page.elements.get('payload-preview').textContent;
  await save(page);
  assert.equal(rows(page).length, 1);
  await choose(page, 'second');
  const saved = rows(page);
  assert.deepEqual(saved.map(({ title }) => title), ['Manager', '']);
  assert.deepEqual(saved[1], before);
  // The second card keeps the link that was on screen.
  assert.equal(saved[0].signedLink, link);
  assert.equal(saved[0].needsSignedCard, undefined);
  assert.deepEqual(duplicates(page), saved.map(({ uid }) => uid).sort());
});

test('Update with a new signed card on screen keeps that card and drops the old link', async () => {
  const local = await signedContact();
  const page = openPage('index.html', '', [local]);
  await type(page, { 'input-name': 'Asha', 'input-mobile': '98765 43210', 'input-title': 'Manager' });
  await generateSigned(page);
  const link = page.elements.get('payload-preview').textContent;
  await save(page);
  await choose(page, 'update');
  const [row, ...others] = rows(page);
  assert.equal(others.length, 0);
  assert.equal(row.signedLink, link);
  assert.notEqual(link, local.signedLink);
  assert.equal(row.title, 'Manager');

  // Without a new signed card, the old link goes and the row is marked.
  const plain = openPage('index.html', '', [local]);
  await type(plain, { 'input-name': 'Asha', 'input-mobile': '98765 43210', 'input-title': 'Manager' });
  await save(plain);
  await choose(plain, 'update');
  assert.equal(rows(plain)[0].uid, local.uid);
  assert.equal(rows(plain)[0].signedLink, undefined);
  assert.equal(rows(plain)[0].needsSignedCard, true);
});

test('New ID allows a second card with the same details, after asking', async () => {
  const page = openPage('index.html');
  const before = await savedAsha(page);
  await page.elements.get('btn-regen-uid').click();
  await generateSigned(page);
  await save(page);
  assert.equal(rows(page).length, 1);
  assert.equal(dialogOpen(page), true);
  await choose(page, 'second');
  assert.equal(rows(page).length, 2);
  assert.notEqual(rows(page)[0].uid, before.uid);
  assert.ok(rows(page)[0].signedLink);
});

test('people who share only a name or only a number are separate and not marked', async () => {
  const page = openPage('index.html');
  await savedAsha(page);
  await generateSigned(page);
  // The form now has the saved contact's ID. The next people must not use it.
  await type(page, { 'input-name': 'Bala' });
  await save(page);
  await type(page, { 'input-name': 'Asha', 'input-mobile': '91234 56789' });
  await save(page);
  const saved = rows(page);
  assert.equal(dialogOpen(page), false);
  assert.deepEqual(saved.map(({ name, mobile }) => [name, mobile]),
    [['Asha', '+919123456789'], ['Bala', '+919876543210'], ['Asha', '+919876543210']]);
  assert.equal(new Set(saved.map(({ uid }) => uid)).size, 3);
  assert.deepEqual(saved.map(({ signedLink }) => !!signedLink), [false, false, true]);
  assert.deepEqual(duplicates(page), []);
});

test('rows that differ only in an optional detail are marked, not deleted or blocked', async () => {
  const saved = [contact({ title: 'Designer' }), contact({ uid: 'MEET-TEST-0002', website: 'https://example.com/' }),
    contact({ uid: 'MEET-TEST-0003', name: 'Bala' })];
  const page = openPage('index.html', '', saved);
  assert.deepEqual(rows(page), saved);
  assert.deepEqual(duplicates(page), ['MEET-TEST-0001', 'MEET-TEST-0002']);
  // Each one can still be opened and updated without a question.
  await loadRow(page, 1);
  await type(page, { 'input-title': 'Manager' });
  await save(page);
  assert.equal(dialogOpen(page), false);
  assert.deepEqual(rows(page).map(({ uid, title }) => [uid, title]),
    [['MEET-TEST-0002', 'Manager'], ['MEET-TEST-0001', 'Designer'], ['MEET-TEST-0003', '']]);
});

test('Restore offers the same choice for a person saved under another ID', async () => {
  const saved = [contact()];
  const text = await backUp(openPage('index.html', '', [contact({ uid: 'MEET-TEST-0002', title: 'Manager' }),
    contact({ uid: 'MEET-TEST-0003', name: 'Bala' })]));
  const restoreWith = async choice => {
    const page = openPage('index.html', '', saved);
    const e = page.elements;
    addButtons(page);
    e.get('backup-file').files = [{ size: text.length, text: async () => text }];
    await e.get('backup-file').dispatch('change');
    const [, select] = e.get('restore-list').children[0].children[0].children;
    assert.deepEqual(select.children.map(({ value }) => value), ['', 'update', 'add']);
    assert.equal(select.value, '', 'left out unless chosen');
    select.value = choice;
    await select.dispatch('change');
    await e.get('btn-restore-confirm').click();
    return page;
  };
  const summary = page => rows(page).map(({ uid, name, title }) => [uid, name, title]);
  const bala = ['MEET-TEST-0003', 'Bala', ''];
  assert.deepEqual(summary(await restoreWith('')), [['MEET-TEST-0001', 'Asha', ''], bala]);
  assert.deepEqual(summary(await restoreWith('update')), [['MEET-TEST-0001', 'Asha', 'Manager'], bala]);
  const second = await restoreWith('add');
  assert.deepEqual(summary(second), [['MEET-TEST-0001', 'Asha', ''], ['MEET-TEST-0002', 'Asha', 'Manager'], bala]);
  assert.deepEqual(duplicates(second), ['MEET-TEST-0001', 'MEET-TEST-0002']);
});

test('updating from a backup keeps a signed link only with the ID and details it holds', async () => {
  const { applyRestore, planRestore } = await load();
  const local = await signedContact();
  const updates = new Map([['MEET-TEST-0002', 'MEET-TEST-0001']]);
  const linked = await signedContact({ uid: 'MEET-TEST-0002', title: 'Manager' });
  assert.equal(planRestore([local], [linked])[0].status, 'copy');
  assert.deepEqual(await applyRestore([local], [linked], updates), [linked]);
  const same = contact({ uid: 'MEET-TEST-0002' });
  assert.deepEqual(await applyRestore([local], [same], updates), [local]);
  const [row] = await applyRestore([local], [{ ...same, title: 'Manager' }], updates);
  assert.equal(row.uid, 'MEET-TEST-0001');
  assert.equal(row.signedLink, undefined);
  assert.equal(row.needsSignedCard, true);
});
