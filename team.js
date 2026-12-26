// The team cards page: one list of people, one card for each. Everything runs
// in the browser. The list, logo and photos are never uploaded or stored.
import { Cards, Contact, fonts, formatPhone, internationalPhone, readLogo, readPhoto, saveFile, savePdf } from './card-tools.js';
import { COLUMNS, FREE_PEOPLE, MAX_PEOPLE, matchPhotos, readPeople, repeatedNumbers, sharedPhotos } from './team-list.js';

const $ = id => document.getElementById(id);
const STYLES = {
  id: { portrait: 'Upright, for a lanyard', landscape: 'Sideways, for a wallet' },
  visit: { bold: 'Colour front', clean: 'White front', code: 'Big QR code' },
};
const SAMPLE = {
  id: {
    fields: { iOrg: 'Example Studio', iPhone: '+91 98765 43210', iValid: '31 Mar 2028', iAddr: '12 Sample Road, Pune 411000' },
    rows: [['Aarav Sharma', 'Product Designer', 'ES-0042', 'Blood group O+', 'aarav.jpg'], ['Meera Nair', 'Accounts', 'ES-0043', 'Blood group B+', 'meera.jpg'], ['Kabir Khan', 'Site Engineer', 'ES-0044', '', '']],
  },
  visit: {
    fields: { vOrg: 'Example Studio', vLine: 'Homes and small shops', vWeb: 'www.example.com', vAddr: '12 Sample Road, Pune 411000' },
    rows: [['Aarav Sharma', 'Product Designer', '98765 43210', 'aarav@example.com'], ['Meera Nair', 'Accounts', '98765 43211', 'meera@example.com'], ['Kabir Khan', 'Site Engineer', '98765 43212', 'kabir@example.com']],
  },
};
const look = { kind: 'id', style: 'portrait', color: 'green' };
const lists = { id: '', visit: '' };
const photos = new Map();
let logo = null;
let view = 0;
let part = 0;
let cards = [];
let people = [];
let saving = false;

const isId = () => look.kind === 'id';
const status = text => { $('save-status').textContent = text; $('list-status').textContent = ''; };
const listStatus = text => { status(''); $('list-status').textContent = text; };
const headings = kind => Object.values(COLUMNS[kind]).map(([name]) => name);
const csv = kind => [headings(kind), ...SAMPLE[kind].rows]
  .map(row => row.map(cell => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell)).join(',')).join('\r\n');

function choices(box, name, items, picked) {
  box.replaceChildren(...items.map(([value, text, color]) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const face = document.createElement('span');
    Object.assign(input, { type: 'radio', name, id: `${name}-${value}`, checked: value === look[name] });
    input.addEventListener('change', () => { look[name] = value; status(''); picked(); });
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

function cardDetails(person, shared, photoName) {
  const key = isId() ? 'iPhone' : 'vPhone';
  const details = { ...shared, ...person, kind: look.kind, color: look.color };
  const tel = internationalPhone(details[key] || '');
  if (tel) details[key] = formatPhone(tel);
  return isId()
    ? { ...details, iTel: tel, iStyle: look.style, photo: photos.get(photoName) || null }
    : { ...details, vTel: tel, vStyle: look.style, vWa: $('vWa').checked, logo };
}

const listText = items => items.join(', ').replace(/, ([^,]*)$/, ' and $1');

function personProblems(s) {
  const required = isId() ? [['iName', 'a name'], ['iNo', 'a card number']] : [['vName', 'a name'], ['vPhone', 'a mobile number']];
  const missing = required.filter(([key]) => !s[key]).map(([, text]) => text);
  const problems = missing.length ? [`add ${listText(missing)}.`] : [];
  if (!isId() && s.vPhone && !s.vTel) {
    problems.push(/e\+/i.test(s.vPhone)
      ? 'the spreadsheet shortened the mobile number. Format that column as text or a plain number, then copy it again.'
      : 'check the mobile number. Outside India, start with the country code.');
  }
  if (s.vEmail && !Contact.normalizeEmail(s.vEmail)) problems.push('check the email.');
  return problems;
}

function sharedProblems(shared) {
  const problems = [];
  if (isId()) {
    const missing = [['iOrg', 'the organisation'], ['iPhone', 'the office phone']].filter(([key]) => !shared[key]).map(([, text]) => text);
    if (missing.length) problems.push(`Add ${listText(missing)}.`);
    if (shared.iPhone && !internationalPhone(shared.iPhone)) problems.push('Check the office phone. Outside India, start with the country code.');
  } else {
    if (!shared.vOrg) problems.push('Add the business name.');
    if (shared.vWeb && !Contact.normalizeWebsite(shared.vWeb)) problems.push('Enter a valid website, such as www.example.com.');
  }
  return problems;
}

function shopMessage(count) {
  const [{ w, h }] = cards;
  return [
    `Please print the attached PDF. It has ${count} different ${count === 1 ? 'card' : 'cards'}, one for each person.`,
    `Finished size: ${w} × ${h} mm${isId() ? ' with rounded corners' : ''}. The PDF is ${w + 6} × ${h + 6} mm, with 3 mm to trim on each side.`,
    'Printed on both sides: each person has two pages, the front and then the back.',
    isId() ? 'Print one of each. Material: white PVC card, about 0.76 mm thick.' : `Print ${$('qty').value} of each. Paper: 300 to 350 gsm, matte.`,
    isId() && look.style === 'portrait' && 'Please use a lanyard holder, or punch the slot in the top 8 mm of the card, where there is no text.',
    'Please keep the QR code at its full size, solid black on white, with no foil or gloss over it.',
    'Please show me one printed card first, so I can scan it.',
    isId() && 'Please delete the file after printing.',
  ].filter(Boolean).join('\n');
}

function showItems(box, items) {
  box.replaceChildren(...items.map(text => {
    const item = document.createElement('li');
    item.textContent = text;
    return item;
  }));
}

function draw() {
  const form = $(isId() ? 'shared-id' : 'shared-visit');
  const shared = Object.fromEntries([...form.querySelectorAll('input[type="text"], input[type="tel"], select')].map(input => [input.id, input.value.trim()]));
  const read = readPeople($('list').value, look.kind);
  const empty = !read.people.length;
  const everyone = empty ? readPeople(csv(look.kind), look.kind).people : read.people;
  const parts = Math.ceil(everyone.length / FREE_PEOPLE);
  part = Math.min(part, parts - 1);
  const from = part * FREE_PEOPLE;
  people = everyone.slice(from, from + FREE_PEOPLE);
  view = Math.min(view, people.length - 1);

  // Before anything is typed, the preview shows the sample organisation.
  const details = empty && !Object.entries(shared).some(([key, value]) => key !== 'iKind' && value)
    ? { ...shared, ...SAMPLE[look.kind].fields } : shared;
  const { matches, unused } = matchPhotos(everyone, isId() && !empty ? [...photos.keys()] : []);
  const inputs = people.map((person, i) => cardDetails(person, details, matches[from + i]));
  cards = inputs.map(input => Cards.build(input, fonts));

  const nameKey = isId() ? 'iName' : 'vName';
  const guides = $('guides').checked;
  const who = people[view][nameKey] || `person ${from + view + 1}`;
  // Cards.svg returns only outlines and escaped image data, never typed text as markup.
  $('front').innerHTML = Cards.svg(cards[view], 'front', guides, `Card for ${who}, front`);
  $('back').innerHTML = Cards.svg(cards[view], 'back', guides, `Card for ${who}, back`);
  $('faces').classList.toggle('faces-tall', cards[view].h > cards[view].w);
  $('who').textContent = `${empty ? 'Sample: ' : ''}${who}, ${from + view + 1} of ${everyone.length}`;
  $('previous').disabled = view === 0;
  $('next').disabled = view === people.length - 1;

  $('part-field').hidden = empty || parts < 2;
  if (!$('part-field').hidden) {
    $('part').replaceChildren(...Array.from({ length: parts }, (_, i) => {
      const last = Math.min(everyone.length, (i + 1) * FREE_PEOPLE);
      return new Option(i * FREE_PEOPLE + 1 === last ? `Person ${last}` : `People ${i * FREE_PEOPLE + 1} to ${last}`, i, false, i === part);
    }));
  }

  const blocking = [];
  if (empty) blocking.push('This is a sample. Add your list to save the cards.');
  else {
    if (everyone.length > MAX_PEOPLE) blocking.push(`This list has ${everyone.length} people. Use up to ${MAX_PEOPLE} at a time.`);
    blocking.push(...sharedProblems(shared));
    if (isId()) {
      const repeated = repeatedNumbers(everyone);
      if (repeated.length) blocking.push(`Card number ${listText(repeated.slice(0, 3))} is used more than once.`);
      const twice = sharedPhotos(matches);
      if (twice.length) blocking.push(`${listText(twice.slice(0, 3))} matches more than one person. Name the photos by card number.`);
    }
    people.forEach((person, i) => {
      const label = `${person[nameKey] || 'No name'} (${from + i + 1})`;
      for (const text of personProblems(inputs[i])) blocking.push(`${label}: ${text}`);
      for (const text of cards[i].warnings) blocking.push(`${label}: ${text}`);
    });
  }
  const shown = blocking.length > 8 ? [...blocking.slice(0, 8), `${blocking.length - 8} more to fix after these.`] : blocking;
  $('problems').classList.toggle('is-sample', empty);
  showItems($('problems'), shown);

  const notes = [];
  if (!empty) {
    notes.push(`${everyone.length} ${everyone.length === 1 ? 'person' : 'people'} in the list.`);
    if (read.ignored.length) notes.push(`Columns not used: ${listText(read.ignored)}.`);
    if (isId()) {
      const without = matches.filter(name => !name).length;
      if (without) notes.push(`${without} without a photo. A plain figure will print.`);
      if (unused.length) notes.push(`Photos that match nobody: ${listText(unused.slice(0, 5))}${unused.length > 5 ? ' and more' : ''}.`);
    }
  }
  showItems($('list-notes'), notes);

  $('save-shop').disabled = $('save-sheet').disabled = saving || blocking.length > 0;
  $('shop-note').textContent = `${people.length * 2} pages: the front and back of each person’s card, with 3 mm extra on each side for cutting.`;
  $('sheet-note').textContent = `${Cards.sheet(cards[0]).n} people on each A4 sheet, with cutting marks. Print both sides at 100% size and flip on the long edge.`;
  $('message').textContent = shopMessage(people.length);
  $('whatsapp-message').href = `https://wa.me/?text=${encodeURIComponent(shopMessage(people.length))}`;
}

async function save(mode) {
  if (saving) return;
  saving = true;
  draw();
  const count = cards.length;
  status(`Making ${count} ${count === 1 ? 'card' : 'cards'}…`);
  try {
    const org = $(isId() ? 'iOrg' : 'vOrg').value;
    await savePdf(cards, mode, isId() ? 'ID cards' : 'Visiting cards', part ? `${org} part ${part + 1}` : org);
    status(`PDF saved with ${count} ${count === 1 ? 'card' : 'cards'}. Check every name, and scan the first printed card before you print the rest.`);
  } catch {
    status('The PDF could not be made. Reload the page and try again.');
  } finally {
    saving = false;
    draw();
  }
}

function pickKind() {
  look.style = Object.keys(STYLES[look.kind])[0];
  view = part = 0;
  $('shared-id').hidden = $('photos-field').hidden = !isId();
  $('shared-visit').hidden = $('qty-field').hidden = isId();
  $('columns').textContent = headings(look.kind).join(', ');
  $('list').value = lists[look.kind];
  choices($('style'), 'style', Object.entries(STYLES[look.kind]), draw);
  draw();
}

function setList(text) {
  $('list').value = lists[look.kind] = text;
  view = part = 0;
  status('');
  draw();
}

$('list').addEventListener('input', () => setList($('list').value));
$('list-file').addEventListener('change', async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Excel workbooks are zip files. This page reads text only.
  if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || bytes[0] === 0xd0) {
    listStatus('That is an Excel workbook. Copy the cells and paste them in the box, or save it as CSV first.');
    return;
  }
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Excel on Windows saves plain CSV in this encoding.
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  setList(text);
});
$('photos').addEventListener('change', async event => {
  const files = [...event.target.files];
  event.target.value = '';
  const failed = [];
  listStatus('Reading photos…');
  for (const file of files) {
    try { photos.set(file.name, await readPhoto(file)); } catch { failed.push(file.name); }
  }
  $('photos-remove').hidden = !photos.size;
  listStatus(failed.length ? `Could not open ${listText(failed.slice(0, 3))}. Use JPG or PNG photos.` : '');
  draw();
});
$('photos-remove').addEventListener('click', () => { photos.clear(); $('photos-remove').hidden = true; $('photos').focus(); draw(); });
$('logo').addEventListener('change', async event => {
  const [file] = event.target.files;
  if (!file) return;
  try { logo = await readLogo(file); status(''); } catch { logo = null; event.target.value = ''; listStatus('That picture could not be opened. Try a JPG or PNG.'); }
  $('logo-remove').hidden = !logo;
  draw();
});
$('logo-remove').addEventListener('click', () => { logo = null; $('logo').value = ''; $('logo-remove').hidden = true; $('logo').focus(); draw(); });
$('sample').addEventListener('click', () => {
  for (const [id, value] of Object.entries(SAMPLE[look.kind].fields)) $(id).value = value;
  setList(csv(look.kind));
});
$('clear').addEventListener('click', () => {
  for (const id of Object.keys(SAMPLE[look.kind].fields)) $(id).value = '';
  if (isId()) { photos.clear(); $('photos-remove').hidden = true; } else { logo = null; $('logo').value = ''; $('logo-remove').hidden = true; }
  setList('');
});
$('template').addEventListener('click', () => saveFile(['\uFEFF', csv(look.kind)], 'text/csv', isId() ? 'id-cards-list.csv' : 'visiting-cards-list.csv'));
$('team-form').addEventListener('input', event => { if (event.target.type !== 'file' && event.target.id !== 'list' && event.target.name !== 'kind') { status(''); draw(); } });
$('team-form').addEventListener('submit', event => event.preventDefault());
$('part').addEventListener('change', () => { part = Number($('part').value); view = 0; status(''); draw(); });
$('previous').addEventListener('click', () => { view--; draw(); });
$('next').addEventListener('click', () => { view++; draw(); });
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

if (location.hash === '#visiting') look.kind = 'visit';
choices($('kind'), 'kind', [['id', 'ID cards'], ['visit', 'Visiting cards']], pickKind);
choices($('color'), 'color', Object.entries(Cards.PALETTE).map(([key, { name, hex }]) => [key, name, hex]), draw);
pickKind();
