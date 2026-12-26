// Draws the sample cards shown on the home page: node site/make-card-images.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as phone from 'libphonenumber-js/min';
import opentype from 'opentype.js';

globalThis.libphonenumber = phone;
await import('../contact.js');
await import('../qr.js');
await import('../cards.js');
const { MeetQRCards: Cards } = globalThis;
const font = weight => opentype.parse(new Uint8Array(readFileSync(new URL(`../fonts/figtree-${weight}.ttf`, import.meta.url))).buffer);
const fonts = { 400: font(400), 600: font(600), 800: font(800) };
const person = { vName: 'Aarav Sharma', vRole: 'Product Designer', vOrg: 'Example Studio', vPhone: '+91 98765 43210', vTel: '+919876543210', vEmail: 'aarav@example.com', vWa: true };
const pass = { iOrg: 'Example Studio', iName: 'Aarav Sharma', iRole: 'Product Designer', iNo: 'ES-0042', iValid: '31 Mar 2028', iKind: 'staff' };
const images = {
  'visiting-card': { ...person, kind: 'visit', vStyle: 'clean', color: 'orange' },
  'id-card': { ...pass, kind: 'id', iStyle: 'landscape', color: 'maroon' },
};
const folder = new URL('../public/cards/', import.meta.url);
mkdirSync(folder, { recursive: true });
for (const [name, details] of Object.entries(images)) {
  writeFileSync(new URL(`${name}.svg`, folder), Cards.svg(Cards.build(details, fonts), 'front', false, 'Sample card'));
}
