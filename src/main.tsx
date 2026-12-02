import './app/globals.css';
import '../styles.css';
import * as phone from 'libphonenumber-js/min';
import '../contact.js';
import '../qr.js';
import { installButtons } from './buttons';
import { installContactsTable } from './contacts-table';

window.libphonenumber = phone;
installButtons();
installContactsTable();
await import('../app.js');
