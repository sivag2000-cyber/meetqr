// Reads a list of people pasted from a spreadsheet or saved as CSV. No DOM.

// One free file holds this many people. The pricing page states the same number.
export const FREE_PEOPLE = 10;
export const MAX_PEOPLE = 500;

// The first heading is the one shown on the page and in the sample file.
export const COLUMNS = {
  id: {
    iName: ['Name', 'full name', 'employee name', 'student name', 'member name'],
    iRole: ['Role', 'job title', 'title', 'designation', 'class', 'department'],
    iNo: ['Card number', 'card no', 'id', 'id no', 'id number', 'staff no', 'staff number', 'employee id', 'employee no', 'roll no', 'roll number', 'member no', 'pass no'],
    iExtra: ['Extra line', 'extra', 'blood group'],
    photo: ['Photo', 'photo file', 'photo name'],
  },
  visit: {
    vName: ['Name', 'full name', 'employee name'],
    vRole: ['Job title', 'title', 'role', 'designation'],
    vPhone: ['Mobile', 'mobile number', 'mobile no', 'phone', 'phone number', 'contact number'],
    vEmail: ['Email', 'email address', 'email id', 'mail'],
  },
};

const plain = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Handles quoted cells, which may hold separators, line breaks and doubled quotes.
export function splitRows(text) {
  const source = text.replace(/^\uFEFF/, '');
  const first = source.split(/\r?\n/).find(line => line.trim()) || '';
  const separator = ['\t', ';', ','].find(mark => first.includes(mark)) || ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.replace(/\s+/g, ' ').trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (char === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (char === separator) endCell();
    else if (char === '\n') endRow();
    else cell += char;
  }
  endRow();
  return rows;
}

// Without a heading row, the columns are read in the order shown on the page.
export function readPeople(text, kind) {
  const columns = Object.entries(COLUMNS[kind]);
  const rows = splitRows(text);
  const keyFor = heading => columns.find(([, names]) => names.some(name => plain(name) === plain(heading)))?.[0];
  const hasHeadings = !!rows.length && rows[0].some(cell => keyFor(cell) === columns[0][0]);
  let keys = columns.map(([key]) => key);
  let ignored = [];
  if (hasHeadings) {
    const headings = rows.shift();
    keys = headings.map(keyFor);
    // When two headings mean the same thing, the first one counts.
    keys = keys.map((key, i) => (keys.indexOf(key) === i ? key : undefined));
    ignored = headings.filter((heading, i) => heading && !keys[i]);
  }
  const people = rows.map(row => {
    const person = Object.fromEntries(columns.map(([key]) => [key, '']));
    keys.forEach((key, i) => { if (key) person[key] = row[i] || ''; });
    return person;
  });
  return { people, ignored };
}

// A photo belongs to the person whose Photo cell, card number or name is its file name.
export function matchPhotos(people, fileNames) {
  const stem = name => plain(name.replace(/\.[a-z0-9]{2,5}$/i, ''));
  const owners = person => [person.photo && stem(person.photo), plain(person.iNo || ''), plain(person.iName || '')].filter(Boolean);
  const matches = people.map(person => {
    for (const key of owners(person)) {
      const found = fileNames.filter(name => stem(name) === key);
      if (found.length) return found[0];
    }
    return null;
  });
  return { matches, unused: fileNames.filter(name => !matches.includes(name)) };
}

// Two people can share a name, so a name alone must not hand one face to both.
export function sharedPhotos(matches) {
  return [...new Set(matches.filter((name, i) => name && matches.indexOf(name) !== i))];
}

export function repeatedNumbers(people) {
  const numbers = people.map(person => person.iNo).filter(Boolean);
  return [...new Set(numbers.filter((number, i) => numbers.indexOf(number) !== i))];
}
