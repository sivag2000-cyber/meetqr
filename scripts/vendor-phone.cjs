const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = path.join(root, 'node_modules', 'libphonenumber-js');
const destination = path.join(root, 'vendor');
fs.mkdirSync(destination, { recursive: true });
fs.copyFileSync(path.join(source, 'bundle', 'libphonenumber-min.js'), path.join(destination, 'libphonenumber-min.js'));
fs.copyFileSync(path.join(source, 'LICENSE'), path.join(destination, 'libphonenumber-LICENSE'));
fs.copyFileSync(path.join(source, 'LICENSE.Apache'), path.join(destination, 'libphonenumber-LICENSE.Apache'));
