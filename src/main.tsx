import './app/globals.css';
import '../styles.css';
import * as phone from 'libphonenumber-js/min';
import '../contact.js';
import '../qr.js';
import '../capacity.js';
import { installButtons } from './buttons';
import { setupAppInstall } from './install';
import { installContactsTable } from './contacts-table';

window.libphonenumber = phone;
installButtons();
setupAppInstall();
installContactsTable();
await import('../app.js');
