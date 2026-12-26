// Backup files for saved contacts. It needs no DOM: app.js reads and writes the
// file, shows the preview and stores the result.
//
// A file is { app, kind, version, created, contacts, checksum }. A contact is a
// saved profile (see contact.js) with its original signed link, if it has one.
// Signing keys are never included.
import { verify } from './signing.js';

const VERSION = 1;
const MAX_FIELD = 4096;
const DETAILS = ['name', 'country', 'mobile', 'whatsapp', 'email', 'company', 'title', 'website', 'linkedin'];
const TEXT_FIELDS = ['uid', ...DETAILS, 'signedLink'];
const FIELDS = [...TEXT_FIELDS, 'whatsappLink'];

const isText = value => typeof value === 'string' && value.length <= MAX_FIELD && !/[\u0000-\u001f\u007f]/.test(value);

async function isSignedLink(link, uid) {
  try {
    const url = new URL(link);
    return /^https?:$/.test(url.protocol) && /\/card\.html$/.test(url.pathname) && !url.search &&
      (await verify(url.hash)).contact.id === uid;
  } catch {
    return false;
  }
}

async function isContact(contact) {
  return !!contact && typeof contact === 'object' && !Array.isArray(contact) &&
    Object.keys(contact).every(key => FIELDS.includes(key)) &&
    TEXT_FIELDS.every(key => contact[key] === undefined || isText(contact[key])) &&
    [undefined, true, false].includes(contact.whatsappLink) &&
    ['uid', 'name', 'mobile'].every(key => contact[key]?.trim()) &&
    (contact.signedLink === undefined || await isSignedLink(contact.signedLink, contact.uid));
}

async function checksum(contacts) {
  const bytes = new TextEncoder().encode(JSON.stringify(contacts));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// skipped counts saved entries that a restore would refuse.
export async function createBackup(profiles) {
  const contacts = [];
  for (const profile of profiles) {
    if (!profile || typeof profile !== 'object') continue;
    const contact = Object.fromEntries(Object.entries(profile).filter(([key]) => FIELDS.includes(key)));
    if (await isContact(contact) && !contacts.some(({ uid }) => uid === contact.uid)) contacts.push(contact);
  }
  const file = {
    app: 'MeetQR', kind: 'contacts-backup', version: VERSION, created: new Date().toISOString(),
    contacts, checksum: await checksum(contacts),
  };
  return { text: JSON.stringify(file, null, 2), count: contacts.length, skipped: profiles.length - contacts.length };
}

// Returns every contact in the file, or throws an Error whose message is shown
// to the user. One bad contact rejects the whole file.
export async function readBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file can’t be read as a MeetQR backup. It may be incomplete or a different kind of file.');
  }
  if (file?.app !== 'MeetQR' || file.kind !== 'contacts-backup') throw new Error('This isn’t a MeetQR backup file.');
  if (file.version !== VERSION) throw new Error('This backup uses a version that this page doesn’t support. Reload the page and try again.');
  const damaged = new Error('This backup is damaged or was edited, so it can’t be restored.');
  if (!Array.isArray(file.contacts) || file.checksum !== await checksum(file.contacts)) throw damaged;
  for (const contact of file.contacts) if (!await isContact(contact)) throw damaged;
  if (new Set(file.contacts.map(({ uid }) => uid)).size !== file.contacts.length) throw damaged;
  return file.contacts;
}

// Profiles saved by older versions leave out newer fields.
export function sameDetails(a, b) {
  return DETAILS.every(key => (a[key] || '') === (b[key] || '')) &&
    (a.whatsappLink !== false) === (b.whatsappLink !== false);
}

// Compares each contact in a backup with the saved ones:
// new      not saved here
// same     already saved
// link     already saved, but without the signed link in the backup
// changed  saved under the same ID with other details or another signed link
// copy     the same details are saved under another ID
export function planRestore(saved, contacts) {
  return contacts.map(contact => {
    const existing = saved.find(({ uid }) => uid === contact.uid);
    let status = 'new';
    if (!existing) {
      if (saved.some(profile => sameDetails(profile, contact))) status = 'copy';
    } else if (!sameDetails(existing, contact)) status = 'changed';
    else if (!contact.signedLink || contact.signedLink === existing.signedLink) status = 'same';
    else status = existing.signedLink ? 'changed' : 'link';
    return { contact, existing, status };
  });
}

// Replaces saved contacts in place and adds the rest at the end, in file order.
// A saved signed link is kept when the backup has none for that contact.
export function applyRestore(saved, contacts) {
  const chosen = new Map(contacts.map(contact => [contact.uid, contact]));
  const list = saved.map(profile => {
    const contact = chosen.get(profile.uid);
    if (!contact) return profile;
    chosen.delete(profile.uid);
    return profile.signedLink && !contact.signedLink ? { ...contact, signedLink: profile.signedLink } : contact;
  });
  return [...list, ...chosen.values()];
}
