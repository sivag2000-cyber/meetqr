const test = require('node:test');
const assert = require('node:assert/strict');
const { openPage, contactHash } = require('./page-harness.cjs');

test('old links are labeled unsigned and mixed envelopes never fall back to unsigned', () => {
  const old = openPage('card.html', contactHash()).elements;
  assert.match(old.get('verification')?.textContent || '', /Unsigned/);
  const mixed = openPage('card.html', contactHash() + '&s1=missing').elements;
  assert.equal(mixed.get('content-area').hidden, true);
});

test('signed fields round-trip, and changed details, missing signatures and swapped keys fail', async () => {
  const { sign, verify, createKey } = await import('../signing.js');
  const pair = await createKey();
  assert.equal(pair.privateKey.extractable, false);
  const data = {uid:'MEET-TEST-2345', name:'மீரா', mobile:'+447400123456',
    whatsapp:'Meera', linkedin:'https://www.linkedin.com/in/meera'};
  const a = await sign(data, pair);
  const b = await sign({...data,name:'Other'}, pair);
  const c = await sign(data, await createKey());
  const result = await verify(a.hash);
  assert.equal(result.contact.n, data.name);
  assert.match(result.code, /^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$/);
  assert.equal(result.code, b.code);
  assert.notEqual(result.code, c.code);
  const [body, pub, sig] = a.hash.split('.');
  for (const invalid of [body+'.'+pub, [b.hash.split('.')[0],pub,sig].join('.'),
    [body,c.hash.split('.')[1],sig].join('.'), a.hash+'&d=abc']) {
    await assert.rejects(verify(invalid));
  }
});

test('signed cards carry the optional fields and accept a contact without them', async () => {
  const { sign, verify, createKey } = await import('../signing.js');
  const { context } = openPage('index.html');
  const pair = await createKey();
  const minimal = { uid: 'MEET-TEST-2345', name: 'Meera', mobile: '+447400123456', whatsappLink: false };
  const full = { ...minimal, whatsappLink: true, whatsapp: 'M', email: 'm@example.com', company: 'A, B; C',
    title: 'Designer', website: 'https://example.com/', linkedin: 'https://www.linkedin.com/in/meera' };
  for (const data of [minimal, full]) {
    const { contact } = await verify((await sign(data, pair)).hash);
    const read = context.MeetQRContact.fromCard(contact);
    for (const [key, value] of Object.entries(data)) assert.equal(read[key], value, key);
  }
});

test('signed cards shared before the optional fields existed still verify', async () => {
  const { verify, createKey } = await import('../signing.js');
  const pair = await createKey();
  const encode = bytes => Buffer.from(bytes).toString('base64url');
  const make = async (version, fields) => {
    const message = `#${version}=${encode(JSON.stringify(fields))}.${encode(await crypto.subtle.exportKey('raw', pair.publicKey))}`;
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, Buffer.from('MeetQR' + message));
    return `${message}.${encode(signature)}`;
  };
  const fields = ['MEET-TEST-2345', 'Meera', '+447400123456', 'M', 'https://www.linkedin.com/in/meera', '2026-01-31'];
  const old = await make('s1', fields);
  const { contact, date } = await verify(old);
  assert.equal(contact.n, 'Meera');
  assert.equal(contact.wa, 1);
  assert.equal(date, '2026-01-31');
  await assert.rejects(verify(old.replace('#s1=', '#s2=')));
  await assert.rejects(make('s1', fields.with(4, '')).then(verify));
  await assert.rejects(make('s2', fields).then(verify));
});
