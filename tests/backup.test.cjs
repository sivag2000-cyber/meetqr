const test = require('node:test');
const assert = require('node:assert/strict');

const load = async () => ({ ...await import('../backup.js'), ...await import('../signing.js') });
const contact = (n, extra = {}) => ({
  uid: `MEET-TEST-${1000 + n}`, name: `Person ${n}`, country: 'IN', mobile: `+9198765${10000 + n}`,
  whatsappLink: true, whatsapp: '', email: '', company: '', title: '', website: '', linkedin: '', ...extra,
});
const signedContact = async (sign, key, data) => ({
  ...data, signedLink: 'https://meetqr.test/card.html' + (await sign(data, key)).hash,
});

test('20 contacts restore exactly into an empty browser, with their signed links and codes', async () => {
  const { createBackup, readBackup, planRestore, applyRestore, sign, verify, createKey } = await load();
  const saved = Array.from({ length: 18 }, (_, i) => contact(i));
  Object.assign(saved[0], { name: 'மீரா சுந்தரம்', company: 'சென்னை கடை', whatsapp: '00420' });
  Object.assign(saved[1], { name: '007 Rao', title: 'A, B; C\\D "E" <i>', whatsappLink: false });
  // Profiles from the first version have fewer fields.
  saved.push({ uid: 'MEET-OLD1-0001', name: 'Old', mobile: '+919876543210', whatsapp: 'Old', linkedin: 'https://www.linkedin.com/in/old' });
  saved.push(await signedContact(sign, await createKey(), contact(19, { name: 'தமிழ்', email: 'a@example.com' })));

  const { text, count, skipped } = await createBackup(saved);
  assert.deepEqual([count, skipped], [20, 0]);
  const contacts = await readBackup(text);
  assert.ok(planRestore([], contacts).every(({ status }) => status === 'new'));
  const restored = await applyRestore([], contacts);
  assert.deepEqual(restored, saved);
  const code = async profile => (await verify(new URL(profile.signedLink).hash)).code;
  assert.equal(await code(restored[19]), await code(saved[19]));

  assert.ok(planRestore(restored, contacts).every(({ status }) => status === 'same'));
});

test('damaged, edited, foreign and unsupported files are refused', async () => {
  const { createBackup, readBackup } = await load();
  const { text } = await createBackup([contact(1), contact(2)]);
  const edit = change => { const file = JSON.parse(text); change(file); return JSON.stringify(file); };
  for (const [bad, message] of [
    [text.slice(0, -40), /can’t be read/],
    ['', /can’t be read/],
    ['null', /isn’t a MeetQR/],
    ['{"contacts":[]}', /isn’t a MeetQR/],
    [edit(f => { f.version = 3; }), /version/],
    [text.replace('Person 1', 'Person 7'), /damaged/],
    [edit(f => { f.contacts.pop(); }), /damaged/],
    [edit(f => { delete f.checksum; }), /damaged/],
    [edit(f => { f.contacts = 'x'; }), /damaged/],
  ]) await assert.rejects(readBackup(bad), message);
});

test('a valid checksum does not admit malformed contacts', async () => {
  const { createHash } = require('node:crypto');
  const { readBackup, sign, createKey } = await load();
  const file = contacts => JSON.stringify({ app: 'MeetQR', kind: 'contacts-backup', version: 1, contacts,
    checksum: createHash('sha256').update(JSON.stringify(contacts)).digest('hex') });
  const good = await signedContact(sign, await createKey(), contact(1));
  assert.deepEqual(await readBackup(file([good])), [good]);
  for (const bad of [
    null, [], { ...good, name: '' }, { ...good, name: 5 }, { ...good, name: 'a\nb' }, { ...good, uid: undefined },
    { ...good, whatsappLink: 'yes' }, { ...good, extra: 'x' },
    { ...good, signedLink: 5 }, { ...good, needsSignedCard: 'yes' },
  ]) await assert.rejects(readBackup(file([contact(2), bad])), /damaged/);
  await assert.rejects(readBackup(file([good, good])), /damaged/);

  // A link that isn't this contact's valid card is dropped, and the contact is kept.
  const { signedLink, ...plain } = good;
  for (const change of [
    { uid: 'MEET-TEST-9999' }, { mobile: '+919000000000' }, { signedLink: 'javascript:alert(1)' },
    { signedLink: signedLink.slice(0, -3) }, { signedLink: signedLink.replace('card.html', 'other.html') },
  ]) {
    const [contact] = await readBackup(file([{ ...good, ...change }]));
    const { signedLink: _, ...kept } = { ...plain, ...change };
    assert.deepEqual(contact, { ...kept, needsSignedCard: true });
  }
});

test('a damaged saved entry is left out so that the file can still be restored', async () => {
  const { createBackup, readBackup } = await load();
  const { text, count, skipped } = await createBackup([contact(1), null, { uid: 'x' }, contact(2)]);
  assert.deepEqual([count, skipped], [2, 2]);
  assert.equal((await readBackup(text)).length, 2);
});

test('the preview sorts contacts, and replacing one keeps a saved link only if it matches', async () => {
  const { planRestore, applyRestore, sign, createKey } = await load();
  const key = await createKey();
  const linked = await signedContact(sign, key, contact(1));
  const relinked = await signedContact(sign, key, contact(5));
  const saved = [contact(0), linked, contact(2), contact(3), relinked];
  const backup = [
    contact(0), contact(1, { title: 'New title' }), await signedContact(sign, key, contact(2)),
    { ...contact(3), uid: 'MEET-COPY-0003' }, contact(4),
    contact(5, { country: 'NP' }),
  ];
  assert.deepEqual(planRestore(saved, backup).map(({ status }) => status), ['same', 'changed', 'link', 'copy', 'new', 'changed']);
  const result = await applyRestore(saved, [backup[1], backup[2], backup[4], backup[5]]);
  assert.deepEqual(result.map(({ uid }) => uid), [...saved, backup[4]].map(({ uid }) => uid));
  assert.equal(result[1].title, 'New title');
  assert.equal(result[1].signedLink, undefined);
  assert.equal(result[1].needsSignedCard, true);
  // The country is not signed, so a different one doesn't affect the link.
  assert.deepEqual(result[4], { ...backup[5], signedLink: relinked.signedLink });
  assert.equal(result[2].signedLink, backup[2].signedLink);
});
