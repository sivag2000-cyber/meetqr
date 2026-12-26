// The visiting card and ID card pages. Everything runs in the browser: the
// logo and photo are never uploaded, and details are not stored.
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
const Cards = window.MeetQRCards;
const Contact = window.MeetQRContact;
const $ = id => document.getElementById(id);
const parseFont = url => opentype.parse(Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0)).buffer);
const fonts = { 400: parseFont(regular), 600: parseFont(semibold), 800: parseFont(bold) };

const visit = document.body.dataset.card === 'visit';
const SAMPLE = visit ? {
  vName: 'Aarav Sharma', vRole: 'Product Designer', vOrg: 'Example Studio', vLine: 'Homes and small shops',
  vPhone: '+91 98765 43210', vEmail: 'aarav@example.com', vWeb: 'www.example.com', vAddr: '12 Sample Road, Pune 411000',
} : {
  iOrg: 'Example Studio', iName: 'Aarav Sharma', iRole: 'Product Designer', iNo: 'ES-0042', iValid: '31 Mar 2028',
  iPhone: '+91 98765 43210', iAddr: '12 Sample Road, Pune 411000', iExtra: '',
};
const FIELDS = Object.keys(SAMPLE);
const STYLES = visit
  ? { bold: 'Colour front', clean: 'White front', code: 'Big QR code' }
  : { portrait: 'Upright, for a lanyard', landscape: 'Sideways, for a wallet' };
const look = { style: Object.keys(STYLES)[0], color: 'green', logo: null, photo: null };
let card;
let saving = false;

function choices(box, name, items) {
  box.replaceChildren(...items.map(([value, text, color]) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const face = document.createElement('span');
    Object.assign(input, { type: 'radio', name, id: `${name}-${value}`, checked: value === look[name] });
    input.addEventListener('change', () => { look[name] = value; draw(); });
    if (color) {
      const dot = document.createElement('i');
      dot.style.background = color;
      face.append(dot);
    }
    face.append(text);
    label.append(input, face);
    return label;
  }));
}

function internationalPhone(value) {
  return Contact.normalizePhone(value) || Contact.normalizePhone(value, 'IN');
}

function readForm() {
  const values = Object.fromEntries(FIELDS.map(id => [id, $(id).value.trim()]));
  const untouched = !Object.values(values).some(Boolean) && !look.logo && !look.photo;
  const shown = untouched ? { ...SAMPLE } : values;
  const key = visit ? 'vPhone' : 'iPhone';
  const tel = internationalPhone(shown[key]);
  if (tel) shown[key] = phone.parsePhoneNumberFromString(tel)?.formatInternational() || tel;
  return {
    ...shown, ...look, untouched, kind: visit ? 'visit' : 'id', [visit ? 'vTel' : 'iTel']: tel,
    [visit ? 'vStyle' : 'iStyle']: look.style, vWa: visit && $('vWa').checked, iKind: visit ? 'staff' : $('iKind').value,
  };
}

// What stops the card from being saved.
function findProblems(s) {
  if (s.untouched) return ['This is a sample. Enter your details to save a card.'];
  const required = visit
    ? [['vName', 'a name'], ['vPhone', 'a mobile number']]
    : [['iOrg', 'the organisation'], ['iName', 'a name'], ['iNo', 'a card number'], ['iPhone', 'the office phone']];
  const missing = required.filter(([id]) => !s[id]).map(([, text]) => text);
  const problems = [];
  if (missing.length) problems.push(`Add ${missing.join(', ').replace(/, ([^,]*)$/, ' and $1')}.`);
  if ((visit ? s.vPhone : s.iPhone) && !(visit ? s.vTel : s.iTel)) problems.push('Check the phone number. Outside India, start with the country code.');
  if (s.vEmail && !Contact.normalizeEmail(s.vEmail)) problems.push('Enter a valid email, such as name@example.com.');
  if (s.vWeb && !Contact.normalizeWebsite(s.vWeb)) problems.push('Enter a valid website, such as www.example.com.');
  return problems;
}

function shopMessage() {
  const count = $('qty').value;
  const size = `${card.w} × ${card.h} mm`;
  return [
    `Please print ${count} ${count === '1' ? 'card' : 'cards'} from the attached PDF.`,
    `Finished size: ${size}${visit ? '' : ' with rounded corners'}. The PDF is ${card.w + 6} × ${card.h + 6} mm, with 3 mm to trim on each side.`,
    'Printed on both sides: page 1 is the front, page 2 is the back.',
    visit ? 'Paper: 300 to 350 gsm, matte.' : 'Material: white PVC card, about 0.76 mm thick.',
    !visit && look.style === 'portrait' && 'Please use a lanyard holder, or punch the slot in the top 8 mm of the card, where there is no text.',
    `Colours are CMYK and the text is already in curves.${look.logo ? ' The logo is RGB.' : look.photo ? ' The photo is RGB.' : ''}`,
    'Please keep the QR code at its full size, solid black on white, with no foil or gloss over it.',
    'Please show me one printed card first, so I can scan it.',
    !visit && 'Please delete the file after printing.',
  ].filter(Boolean).join('\n');
}

function draw() {
  const s = readForm();
  const guides = $('guides').checked;
  card = Cards.build(s, fonts);
  const who = `${visit ? 'Visiting card' : 'ID card'} for ${(visit ? s.vName : s.iName) || 'no one yet'}`;
  // Cards.svg returns only outlines and escaped image data, never typed text as markup.
  $('front').innerHTML = Cards.svg(card, 'front', guides, `${who}, front`);
  $('back').innerHTML = Cards.svg(card, 'back', guides, `${who}, back`);
  $('faces').classList.toggle('faces-tall', card.h > card.w);
  $('size').textContent = guides
    ? 'The red line is where the card is cut. Text stays inside the blue line.'
    : `${s.untouched ? 'Sample card. ' : ''}Finished size ${card.w} × ${card.h} mm.`;

  const blocking = [...findProblems(s), ...card.warnings];
  const notes = !visit && !s.photo && !blocking.length ? ['There is no photo yet, so the plain figure will print.'] : [];
  $('problems').classList.toggle('is-note', s.untouched || !blocking.length);
  $('problems').replaceChildren(...[...blocking, ...notes].map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
  $('save-shop').disabled = $('save-sheet').disabled = saving || blocking.length > 0;
  $('sheet-note').textContent = `${Cards.sheet(card).n} cards on one page with cutting marks, for a shop with an ordinary colour printer. Print both sides at 100% size and flip on the long edge.`;
  $('message').textContent = shopMessage();
  $('whatsapp-message').href = `https://wa.me/?text=${encodeURIComponent(shopMessage())}`;
}

const status = text => { $('save-status').textContent = text; };

async function save(mode) {
  if (saving) return;
  saving = true;
  draw();
  status('Making the PDF…');
  try {
    const PDFLib = await import('pdf-lib');
    const bytes = await Cards.pdf(card, mode, visit ? 'Visiting card' : 'ID card', PDFLib);
    const slug = $(visit ? 'vName' : 'iName').value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'card';
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}-${visit ? 'visiting-card' : 'id-card'}${mode === 'sheet' ? '-a4-sheet' : ''}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status('PDF saved. Scan the QR code on the first printed card before you print the rest.');
  } catch {
    status('The PDF could not be made. Reload the page and try again.');
  } finally {
    saving = false;
    draw();
  }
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

async function readLogo(file) {
  const canvas = await redraw(file, 1000);
  return { src: canvas.toDataURL('image/png'), w: canvas.width, h: canvas.height };
}

// 690 × 840 pixels is 760 dpi at 23 × 28 mm. Faces sit high, so crop more from below.
async function readPhoto(file) {
  const canvas = await redraw(file, 690, 840, (context, picture) => {
    const scale = Math.max(690 / picture.width, 840 / picture.height);
    const [w, h] = [picture.width * scale, picture.height * scale];
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 690, 840);
    context.drawImage(picture, (690 - w) / 2, (840 - h) * 0.3, w, h);
  });
  return canvas.toDataURL('image/jpeg', 0.92);
}

const pictureKey = visit ? 'logo' : 'photo';
function setPicture(value) {
  look[pictureKey] = value;
  $(`${pictureKey}-remove`).hidden = !value;
  if (!value) $(pictureKey).value = '';
  draw();
}
$(pictureKey).addEventListener('change', async event => {
  const [file] = event.target.files;
  if (!file) return;
  try {
    setPicture(await (visit ? readLogo : readPhoto)(file));
    status('');
  } catch {
    setPicture(null);
    status('That picture could not be opened. Try a JPG or PNG.');
  }
});
$(`${pictureKey}-remove`).addEventListener('click', () => { setPicture(null); $(pictureKey).focus(); });

function fillForm(values) {
  FIELDS.forEach(id => { $(id).value = values[id] || ''; });
  status('');
  draw();
}
$('sample').addEventListener('click', () => fillForm(SAMPLE));
$('clear').addEventListener('click', () => { fillForm({}); setPicture(null); });
$('card-form').addEventListener('input', event => { if (event.target.type !== 'file') { status(''); draw(); } });
$('card-form').addEventListener('submit', event => event.preventDefault());
$('guides').addEventListener('change', draw);
$('save-shop').addEventListener('click', () => save('shop'));
$('save-sheet').addEventListener('click', () => save('sheet'));
$('copy-message').addEventListener('click', async event => {
  try {
    await navigator.clipboard.writeText($('message').textContent);
    event.target.textContent = 'Copied';
    setTimeout(() => { event.target.textContent = 'Copy this message'; }, 1800);
  } catch {
    getSelection().selectAllChildren($('message'));
  }
});

$('shop-note').textContent = `One card, front and back, with 3 mm extra on each side for cutting. ${visit ? 'For any visiting card printer.' : 'For a PVC card printer.'}`;
choices($('style'), 'style', Object.entries(STYLES));
choices($('color'), 'color', Object.entries(Cards.PALETTE).map(([key, { name, hex }]) => [key, name, hex]));

// Details handed over by the QR page, read once.
let details = {};
if (visit) {
  try {
    const sent = JSON.parse(sessionStorage.getItem('meetqr_card_details'));
    sessionStorage.removeItem('meetqr_card_details');
    if (sent) {
      details = { vName: sent.name, vRole: sent.title, vOrg: sent.company, vPhone: sent.mobile, vEmail: sent.email, vWeb: sent.website };
      details.vPhone = phone.parsePhoneNumberFromString(sent.mobile)?.formatInternational() || sent.mobile;
      details.vWeb = (sent.website || '').replace(/^https?:\/\//, '').replace(/\/$/, '');
      $('vWa').checked = sent.whatsappLink !== false;
    }
  } catch { /* Start empty. */ }
}
if (details.vName) fillForm(details);
else draw();
