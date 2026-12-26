// Shared by the single card pages (print.js) and the team page (team.js).
import * as phone from 'libphonenumber-js/min';
import opentype from 'opentype.js';
import './contact.js';
import './qr.js';
import './cards.js';
// Inlined because the site's security policy allows no network requests.
import regular from './fonts/figtree-400.ttf?inline';
import semibold from './fonts/figtree-600.ttf?inline';
import bold from './fonts/figtree-800.ttf?inline';

window.libphonenumber = phone;
export const Cards = window.MeetQRCards;
export const Contact = window.MeetQRContact;
const parseFont = url => opentype.parse(Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0)).buffer);
export const fonts = { 400: parseFont(regular), 600: parseFont(semibold), 800: parseFont(bold) };

export function internationalPhone(value) {
  return Contact.normalizePhone(value) || Contact.normalizePhone(value, 'IN');
}

export function formatPhone(number) {
  return phone.parsePhoneNumberFromString(number)?.formatInternational() || number;
}

export function saveFile(parts, type, name) {
  const url = URL.createObjectURL(new Blob(parts, { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// cards is one card, or a list with one card for each person.
export async function savePdf(cards, mode, title, name) {
  const PDFLib = await import('pdf-lib');
  const bytes = await Cards.pdf(cards, mode, title, PDFLib);
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'card';
  saveFile([bytes], 'application/pdf', `${slug}-${title.toLowerCase().replace(/ /g, '-')}${mode === 'sheet' ? '-a4-sheet' : ''}.pdf`);
}

async function redraw(file, width, height, paint) {
  const picture = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const size = paint ? [width, height] : (() => {
    const scale = Math.min(1, width / Math.max(picture.width, picture.height));
    return [picture.width, picture.height].map(side => Math.max(1, Math.round(side * scale)));
  })();
  [canvas.width, canvas.height] = size;
  const context = canvas.getContext('2d');
  if (paint) paint(context, picture);
  else context.drawImage(picture, 0, 0, ...size);
  return canvas;
}

export async function readLogo(file) {
  const canvas = await redraw(file, 1000);
  return { src: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height };
}

// 690 × 840 pixels is 760 dpi at 23 × 28 mm. Faces sit high, so crop more from below.
export async function readPhoto(file) {
  const canvas = await redraw(file, 690, 840, (context, picture) => {
    const scale = Math.max(690 / picture.width, 840 / picture.height);
    const [w, h] = [picture.width * scale, picture.height * scale];
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 690, 840);
    context.drawImage(picture, (690 - w) / 2, (840 - h) * 0.3, w, h);
  });
  return canvas.toDataURL('image/jpeg', 0.92);
}
