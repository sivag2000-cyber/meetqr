const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const root = path.resolve(__dirname, '..');

// A small DOM adapter for regression tests. Actual browser UAT is separate.
function openPage(filename, hash = '', savedProfiles = []) {
  const html = fs.readFileSync(path.join(root, filename), 'utf8');
  const elements = new Map();
  const downloads = [];
  const blobs = new Map();
  const storage = new Map();
  storage.set('meetqr_saved_profiles_v1', JSON.stringify(savedProfiles));
  function element(id = '') {
    const classes = new Set();
    return {
      id, value: '', textContent: '', hidden: false, disabled: false, children: [],
      events: {}, href: '', download: '',
      classList: { add: c => classes.add(c), remove: c => classes.delete(c) },
      appendChild(child) { this.children.push(child); },
      removeChild(child) { this.children = this.children.filter(c => c !== child); },
      addEventListener(event, fn) { (this.events[event] ??= []).push(fn); },
      click() {
        if (this.download) downloads.push({ name: this.download, blob: blobs.get(this.href) });
        return this.dispatch('click');
      },
      dispatch(event) {
        return Promise.all((this.events[event] || []).map(fn => fn({ preventDefault() {} })));
      },
      reset() {
        for (const el of elements.values()) el.value = '';
        elements.get('select-format').value = 'vcard';
      },
      getContext: () => ({ fillRect() {} }),
      toBlob: fn => fn(new Blob(['png'])),
    };
  }
  for (const match of html.matchAll(/id="([^"]+)"/g)) elements.set(match[1], element(match[1]));
  if (elements.has('select-format')) elements.get('select-format').value = 'vcard';
  if (elements.has('error-area')) elements.get('error-area').hidden = true;
  const document = {
    getElementById: id => elements.get(id),
    createElement: () => element(),
    body: element(),
  };
  class TestURL extends URL {
    static createObjectURL(blob) {
      const url = `blob:test-${blobs.size}`;
      blobs.set(url, blob);
      return url;
    }
    static revokeObjectURL() {}
  }
  const context = vm.createContext({
    document, URL: TestURL, Blob, TextEncoder, TextDecoder, Uint8Array,
    atob, btoa, crypto: webcrypto,
    location: { protocol: 'https:', href: `https://meetqr.test/${filename}`, hash },
    localStorage: { getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v) },
    navigator: { clipboard: { writeText: async () => {} } },
    setTimeout: () => 1, clearTimeout() {}, print() {},
  });
  context.window = context;
  for (const match of html.matchAll(/<script(?:\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g)) {
    const source = match[1]
      ? fs.readFileSync(path.join(root, match[1].split('?')[0]), 'utf8')
      : match[2];
    vm.runInContext(source, context, { timeout: 3000 });
  }
  return { context, elements, downloads };
}

function contactHash(overrides = {}) {
  const data = { id: 'MEET-TEST-1234', n: 'Test Contact', m: '+91 98765 43210',
    w: 'Test', l: 'https://www.linkedin.com/in/test', ...overrides };
  return '#d=' + Buffer.from(JSON.stringify(data)).toString('base64url');
}

module.exports = { openPage, contactHash, root };
