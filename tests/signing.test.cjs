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
