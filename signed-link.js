// The one check that decides whether a saved contact keeps its signed link.
// Save, Backup, Restore and opening the page all use it.
//
// Dropping a link only removes it from this browser or file. It does not revoke
// copies already shared or printed: they still open and still verify, with the
// details they were signed with.
import { verify, SIGNED_FIELDS } from './signing.js';

const sameValue = (key, contact, card) => key === 'whatsappLink'
  ? (contact[key] !== false) === (card.wa !== 0)
  : (contact[key] || '') === (card[SIGNED_FIELDS[key].card] || '');

// matches is true when the signature is valid and every signed field equals the
// contact's. Fields the link does not cover, such as the country, are ignored.
// code is null when the link is not a valid signed card.
export async function checkSignedLink(contact, link = contact.signedLink) {
  try {
    const url = new URL(link);
    if (!/^https?:$/.test(url.protocol) || !/\/card\.html$/.test(url.pathname) || url.search) throw new Error('Not a card link');
    const { contact: card, code, fields } = await verify(url.hash);
    return { code, matches: fields.every(key => sameValue(key, contact, card)) };
  } catch {
    return { code: null, matches: false };
  }
}

// Returns the contact with its link untouched, or without the link and marked
// needsSignedCard. It never signs. The comparison code is always worked out
// from the link, so it goes when the link goes.
export async function withCheckedLink(contact) {
  if (contact.signedLink === undefined) return contact;
  const { signedLink, needsSignedCard, ...rest } = contact;
  if (!(await checkSignedLink(contact)).matches) return { ...rest, needsSignedCard: true };
  return needsSignedCard === undefined ? contact : { ...rest, signedLink };
}

// Marks contacts whose link doesn't match them, and keeps the link. Used when the
// page opens, so that opening it deletes nothing. Save and Backup drop the link.
export function flagStaleLinks(contacts) {
  return Promise.all(contacts.map(async contact =>
    !contact?.signedLink || contact.needsSignedCard || (await checkSignedLink(contact)).matches
      ? contact : { ...contact, needsSignedCard: true }));
}
