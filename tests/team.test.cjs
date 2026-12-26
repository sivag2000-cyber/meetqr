const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const opentype = require('opentype.js');
const PDFLib = require('pdf-lib');

const root = path.resolve(__dirname, '..');
let list;
let Cards;
let fonts;

test.before(async () => {
  globalThis.libphonenumber = require('libphonenumber-js/min');
  for (const file of ['contact.js', 'qr.js', 'cards.js']) await import(`../${file}`);
  list = await import('../team-list.js');
  Cards = globalThis.MeetQRCards;
  fonts = Object.fromEntries([400, 600, 800].map(weight =>
    [weight, opentype.parse(new Uint8Array(fs.readFileSync(path.join(root, `fonts/figtree-${weight}.ttf`))).buffer)]));
});

test('spreadsheet cells and CSV files give the same people', () => {
  const pasted = list.readPeople('Employee ID\tFull Name\tDesignation\tSalary\nES-1\tAsha Rao\tManager, North\t10\n\nES-2\tRavi "RK" Iyer\t\t20\n', 'id');
  const file = list.readPeople('\uFEFFEmployee ID,Full Name,Designation,Salary\r\nES-1,Asha Rao,"Manager, North",10\r\nES-2,"Ravi ""RK"" Iyer",,20', 'id');
  assert.deepEqual(pasted, file);
  assert.deepEqual(pasted.ignored, ['Salary']);
  assert.deepEqual(pasted.people.map(p => [p.iName, p.iRole, p.iNo]), [['Asha Rao', 'Manager, North', 'ES-1'], ['Ravi "RK" Iyer', '', 'ES-2']]);
});

test('a list without headings is read in the order shown, and nobody is dropped', () => {
  const { people } = list.readPeople('Asha Rao\tManager\t98765 43210\tasha@example.com\nRavi Iyer\tSales\t98765 43211', 'visit');
  assert.deepEqual(people.map(p => [p.vName, p.vPhone, p.vEmail]), [['Asha Rao', '98765 43210', 'asha@example.com'], ['Ravi Iyer', '98765 43211', '']]);
});

test('photos go to the right person, and doubtful matches are reported', () => {
  const people = [
    { iName: 'Asha Rao', iNo: 'ES-1', photo: '' }, { iName: 'Ravi Iyer', iNo: 'ES-2', photo: 'team lead.png' },
    { iName: 'Asha Rao', iNo: 'ES-3', photo: '' }, { iName: 'Kabir Khan', iNo: 'ES-4', photo: '' },
  ];
  const byNumber = list.matchPhotos(people, ['es-1.JPG', 'Team Lead.png', 'es_3.jpg', 'office.jpg']);
  assert.deepEqual(byNumber, { matches: ['es-1.JPG', 'Team Lead.png', 'es_3.jpg', null], unused: ['office.jpg'] });
  assert.deepEqual(list.sharedPhotos(list.matchPhotos(people, ['Asha Rao.jpg']).matches), ['Asha Rao.jpg']);
  assert.deepEqual(list.repeatedNumbers([{ iNo: 'A' }, { iNo: 'B' }, { iNo: 'A' }, { iNo: '' }, { iNo: '' }]), ['A']);
});

test('each back prints behind its own front when the A4 sheet is flipped', async () => {
  const people = Array.from({ length: 11 }, (_, i) => ({ w: 54, h: 86, i }));
  // Marks where each card is drawn, instead of drawing it.
  const drawn = [];
  for (const card of people) for (const side of ['front', 'back']) card[side] = [{ t: 'path', d: `${side} ${card.i}`, c: { cmyk: [0, 0, 0, 1] } }];
  let pages = 0;
  const page = () => {
    const number = pages++;
    return { getHeight: () => 0, pushOperators() {}, drawLine() {}, drawSvgPath: (d, { x, y }) => drawn.push({ number, d, x: x * 25.4 / 72, y }) };
  };
  const stub = { ...PDFLib, PDFDocument: { create: async () => ({ setTitle() {}, setCreator() {}, setProducer() {}, addPage: page, save() {} }) } };
  await Cards.pdf(people, 'sheet', 'ID cards', stub);
  assert.equal(pages, 4);
  for (const { i } of people) {
    const front = drawn.filter(mark => mark.d === `front ${i}`);
    const back = drawn.filter(mark => mark.d === `back ${i}`);
    assert.deepEqual([front.length, back.length, back[0].number - front[0].number], [1, 1, 1]);
    assert.ok(Math.abs(front[0].x + 54 + back[0].x - 210) < 0.01 && front[0].y === back[0].y, `card ${i}`);
  }
});

test('the print shop PDF has two pages for each person', async () => {
  const cards = ['Asha Rao', 'Ravi Iyer', 'Kabir Khan'].map((iName, i) => Cards.build({
    kind: 'id', color: 'blue', iStyle: 'landscape', iKind: 'staff', iOrg: 'Example Studio', iName, iNo: `ES-${i}`, iPhone: '+91 98765 43210', iTel: '+919876543210',
  }, fonts));
  assert.equal(new Set(cards.map(card => card.payload)).size, 3);
  const doc = await PDFLib.PDFDocument.load(await Cards.pdf(cards, 'shop', 'ID cards', PDFLib));
  assert.equal(doc.getPageCount(), 6);
});

test('pages state the free limit that the code applies', () => {
  const free = `${list.FREE_PEOPLE} people`;
  for (const file of ['pricing.html', 'team-cards.html', 'site/llms.txt']) assert.ok(fs.readFileSync(path.join(root, file), 'utf8').includes(free), file);
});
