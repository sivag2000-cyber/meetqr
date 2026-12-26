const curve = { name: 'ECDSA', namedCurve: 'P-256' };
const algorithm = { name: 'ECDSA', hash: 'SHA-256' };
const encoder = new TextEncoder();
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function decode(value) {
  const bytes = Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  if (encode(bytes) !== value) throw new Error('Invalid encoding');
  return bytes;
}

export function createKey() {
  return crypto.subtle.generateKey(curve, false, ['sign', 'verify']);
}

// Generate outside the transaction. Concurrent tabs recheck the stored key
// inside a serialized write transaction, and use it only after commit.
export async function profileKey(uid) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('meetqr-keys', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  function lookup(candidate) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('keys', candidate ? 'readwrite' : 'readonly');
      const store = tx.objectStore('keys');
      const request = store.get(uid);
      let pair;
      request.onsuccess = () => {
        pair = request.result;
        if (!pair && candidate) {
          store.add(candidate, uid);
          pair = candidate;
        }
      };
      tx.oncomplete = () => resolve(pair);
      tx.onabort = () => reject(tx.error);
    });
  }
  try {
    return await lookup() || await lookup(await createKey());
  } finally {
    db.close();
  }
}

async function fingerprint(raw) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw));
  const bits = [...digest.slice(0, 10)].map(b => b.toString(2).padStart(8, '0')).join('');
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  return bits.match(/.{5}/g).map(group => alphabet[parseInt(group, 2)]).join('').match(/.{4}/g).join('-');
}

// Everything a signature covers, in payload order. This is the only list: sign,
// verify and signed-link.js all read it. card is the name in a shared card, and
// s1 marks the fields that older #s1= links also cover.
export const SIGNED_FIELDS = {
  uid: { card: 'id', s1: true, required: true },
  name: { card: 'n', s1: true, required: true },
  mobile: { card: 'm', s1: true, required: true },
  whatsapp: { card: 'w', s1: true },
  linkedin: { card: 'l', s1: true },
  date: { s1: true, required: true }, // When it was signed. Not a contact detail.
  email: { card: 'e' },
  company: { card: 'o' },
  title: { card: 't' },
  website: { card: 'u' },
  whatsappLink: { card: 'wa', required: true },
};
const payloadFields = version => Object.keys(SIGNED_FIELDS).filter(key => version === 's2' || SIGNED_FIELDS[key].s1);

export async function sign(data, pair) {
  const values = { ...data, date: new Date().toISOString().slice(0, 10), whatsappLink: data.whatsappLink ? '1' : '0' };
  const fields = payloadFields('s2').map(key => values[key] || '');
  const body = encode(encoder.encode(JSON.stringify(fields)));
  const raw = await crypto.subtle.exportKey('raw', pair.publicKey);
  const message = '#s2=' + body + '.' + encode(raw);
  const signature = await crypto.subtle.sign(algorithm, pair.privateKey, encoder.encode('MeetQR' + message));
  const hash = message + '.' + encode(signature);
  const { code } = await verify(hash);
  return { hash, code };
}

export async function verify(hash) {
  const match = /^#(s[12])=([\w-]{1,2048})\.([\w-]{87})\.([\w-]{86})$/.exec(hash);
  if (!match) throw new Error('Invalid signed card');
  const [, version, body, pub, sig] = match;
  const raw = decode(pub);
  const key = await crypto.subtle.importKey('raw', raw, curve, false, ['verify']);
  const message = encoder.encode('MeetQR#' + version + '=' + body + '.' + pub);
  if (!await crypto.subtle.verify(algorithm, key, decode(sig), message)) {
    throw new Error('Signature mismatch');
  }
  const values = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decode(body)));
  // Every field is required in s1 cards.
  const keys = payloadFields(version);
  if (!Array.isArray(values) || values.length !== keys.length || values.some(x => typeof x !== 'string') ||
      keys.some((key, i) => (version === 's1' || SIGNED_FIELDS[key].required) && !values[i].trim())) {
    throw new Error('Invalid fields');
  }
  const { date, ...details } = Object.fromEntries(keys.map((key, i) => [key, values[i]]));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new Error('Invalid creation date');
  }
  const fields = Object.keys(details);
  const contact = Object.fromEntries(fields.map(key => [SIGNED_FIELDS[key].card, details[key]]));
  contact.wa = details.whatsappLink === '0' ? 0 : 1;
  // fields names the contact details that this signature covers.
  return { contact, fields, date, code: await fingerprint(raw) };
}
