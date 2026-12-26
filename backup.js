// Backup files for saved contacts. It needs no DOM: app.js reads and writes the
// file, shows the preview and stores the result.
//
// A file is { app, kind, version, created, contacts, checksum }. A contact is a
// saved profile (see contact.js) with its original signed link, if it still
// matches the contact. Signing keys are never included.
import './contact.js';
import { withCheckedLink } from './signed-link.js';

const { DETAILS, changedDetails, findSamePerson } = globalThis.MeetQRContact;

// Version 2 added needsSignedCard.
const VERSION = 2;
const MAX_FIELD = 4096;
const TEXT_FIELDS = ['uid', ...Object.keys(DETAILS).filter(key => key !== 'whatsappLink'), 'signedLink'];
const FLAGS = ['whatsappLink', 'needsSignedCard'];
const FIELDS = [...TEXT_FIELDS, ...FLAGS];

const isText = value => typeof value === 'string' && value.length <= MAX_FIELD && !/[\u0000-\u001f\u007f]/.test(value);

function isContact(contact) {
  return !!contact && typeof contact === 'object' && !Array.isArray(contact) &&
    Object.keys(contact).every(key => FIELDS.includes(key)) &&
    TEXT_FIELDS.every(key => contact[key] === undefined || isText(contact[key])) &&
    FLAGS.every(key => [undefined, true, false].includes(contact[key])) &&
    ['uid', 'name', 'mobile'].every(key => contact[key]?.trim());
}

async function checksum(contacts) {
  const bytes = new TextEncoder().encode(JSON.stringify(contacts));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// skipped counts saved entries that a restore would refuse. dropped counts
// contacts whose signed link no longer matched them, so only the contact is in
// the file. contacts is what the file holds.
export async function createBackup(profiles) {
  const contacts = [];
  let dropped = 0;
  for (const profile of profiles) {
    if (!profile || typeof profile !== 'object') continue;
    const contact = Object.fromEntries(Object.entries(profile).filter(([key]) => FIELDS.includes(key)));
    if (!isContact(contact) || contacts.some(({ uid }) => uid === contact.uid)) continue;
    const checked = await withCheckedLink(contact);
    if (contact.signedLink !== undefined && checked.signedLink === undefined) dropped++;
    contacts.push(checked);
  }
  const file = {
    app: 'MeetQR', kind: 'contacts-backup', version: VERSION, created: new Date().toISOString(),
    contacts, checksum: await checksum(contacts),
  };
  return {
    text: JSON.stringify(file, null, 2), contacts, dropped,
    count: contacts.length, skipped: profiles.length - contacts.length,
  };
}

// Returns every contact in the file, or throws an Error whose message is shown
// to the user. One malformed contact rejects the whole file. A signed link that
// doesn't match its contact is dropped and the contact is kept, because version
// 1 files could hold such links.
export async function readBackup(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file can’t be read as a MeetQR backup. It may be incomplete or a different kind of file.');
  }
  if (file?.app !== 'MeetQR' || file.kind !== 'contacts-backup') throw new Error('This isn’t a MeetQR backup file.');
  if (![1, VERSION].includes(file.version)) throw new Error('This backup uses a version that this page doesn’t support. Reload the page and try again.');
  const damaged = new Error('This backup is damaged or was edited, so it can’t be restored.');
  if (!Array.isArray(file.contacts) || file.checksum !== await checksum(file.contacts)) throw damaged;
  for (const contact of file.contacts) if (!isContact(contact)) throw damaged;
  if (new Set(file.contacts.map(({ uid }) => uid)).size !== file.contacts.length) throw damaged;
  return Promise.all(file.contacts.map(withCheckedLink));
}

// Compares each contact in a backup with the saved ones:
// new      not saved here
// same     already saved
// link     already saved, but without a signed link that matches it
// changed  saved under the same ID with other details or another signed link
// copy     the same person (name and mobile) is saved under another ID
export function planRestore(saved, contacts) {
  return contacts.map(contact => {
    const existing = saved.find(({ uid }) => uid === contact.uid);
    const match = existing ? undefined : findSamePerson(saved, contact);
    let status = 'new';
    if (!existing) {
      if (match) status = 'copy';
    } else if (changedDetails(existing, contact).length) status = 'changed';
    else if (!contact.signedLink || contact.signedLink === existing.signedLink) status = 'same';
    else status = existing.signedLink && !existing.needsSignedCard ? 'changed' : 'link';
    return { contact, existing, match, status };
  });
}

// updates says which saved contact a copy replaces: a Map from the ID in the
// backup to the saved ID. A copy without a signed link takes the saved ID, so
// that its card keeps the same key. A signed link belongs to its own ID.
//
// Replaces saved contacts in place and adds the rest at the end, in file order.
// When the backup has no link for a contact, the link saved here is kept only if
// it matches the restored details.
export async function applyRestore(saved, contacts, updates = new Map()) {
  const chosen = new Map(contacts.map(contact => [updates.get(contact.uid) ?? contact.uid, contact]));
  const list = await Promise.all(saved.map(profile => {
    let contact = chosen.get(profile.uid);
    if (!contact) return profile;
    chosen.delete(profile.uid);
    if (!contact.signedLink && contact.uid !== profile.uid) contact = { ...contact, uid: profile.uid };
    return profile.signedLink && !contact.signedLink ? withCheckedLink({ ...contact, signedLink: profile.signedLink }) : contact;
  }));
  return [...list, ...chosen.values()];
}
