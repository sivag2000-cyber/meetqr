const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const root = path.resolve(__dirname, '..');

// Enough of IndexedDB for signing.js to store its keys.
const keys = new Map();
globalThis.indexedDB = {
  open() {
    const request = {};
    const db = {
      close() {},
      transaction() {
        const tx = { objectStore: () => ({
          get(id) { const get = { result: keys.get(id) }; queueMicrotask(() => { get.onsuccess(); tx.oncomplete(); }); return get; },
          add(value, id) { keys.set(id, value); },
        }) };
        return tx;
      },
    };
    queueMicrotask(() => { request.result = db; request.onsuccess(); });
    return request;
  },
};

// A small DOM adapter for regression tests. Actual browser UAT is separate.
function openPage(filename, hash = '', savedProfiles = [], runScripts = true) {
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
      events: {}, href: '', download: '', checked: false,
      focus() {}, scrollIntoView() {},
      set innerHTML(value) { this.children = []; },
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
      appendChild(child) { this.children.push(child); },
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      showModal() { this.open = true; },
      close() { this.open = false; },
      removeChild(child) { this.children = this.children.filter(c => c !== child); },
      addEventListener(event, fn) { (this.events[event] ??= []).push(fn); },
      click() {
        if (this.download) downloads.push({ name: this.download, blob: blobs.get(this.href) });
        return this.dispatch('click');
      },
      dispatch(event) {
        const handlers = [...(this.events[event] || []), this[`on${event}`]].filter(Boolean);
        return Promise.all(handlers.map(fn => fn({ preventDefault() {} })));
      },
      reset() {
        for (const el of elements.values()) el.value = '';
        elements.get('select-format').value = 'vcard';
        elements.get('type-contact').checked = elements.get('input-whatsapp-link').checked = true;
        elements.get('type-link').checked = false;
      },
      getContext: () => ({ fillRect() {} }),
      toBlob: fn => fn(new Blob(['png'])),
    };
  }
  for (const match of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    const el = element(match[1]);
    el.hidden = /\shidden(?:\s|>)/.test(match[0]);
    el.checked = /\schecked(?:\s|>)/.test(match[0]);
    elements.set(match[1], el);
  }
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
    matchMedia: () => ({ matches: false }),
    navigator: { clipboard: { writeText: async () => {} } },
    setTimeout: () => 1, clearTimeout() {}, print() {},
  });
  context.window = context;
  // Execute the dependency in the same VM realm as the calling code.
  const phoneBundle = path.join(root, 'node_modules/libphonenumber-js/bundle/libphonenumber-min.js');
  vm.runInContext(fs.readFileSync(phoneBundle, 'utf8'), context);
  // Business-logic tests use the DOM adapter; React composition is exercised
  // by the UI suite and production-build browser UAT.
  const entries = filename === 'index.html' ? ['contact.js', 'qr.js', 'capacity.js', 'app.js'] : ['contact.js', 'recipient.js'];
  for (const entry of runScripts ? entries : []) {
    const source = fs.readFileSync(path.join(root, entry), 'utf8').replace(/^export \{\};?\s*$/gm, '');
    vm.runInContext(source, context, {
      timeout: 3000, filename: path.join(root, entry),
      // Lets app.js load signing.js and the other modules on demand.
      importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
    });
  }
  return { context, elements, downloads, storage };
}

function contactHash(overrides = {}) {
  const data = { id: 'MEET-TEST-1234', n: 'Test Contact', m: '+91 98765 43210',
    w: 'Test', l: 'https://www.linkedin.com/in/test', ...overrides };
  return '#d=' + Buffer.from(JSON.stringify(data)).toString('base64url');
}

module.exports = { openPage, contactHash, root };
