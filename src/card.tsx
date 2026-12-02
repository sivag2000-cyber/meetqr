import './app/globals.css';
import '../styles.css';
import '../contact.js';
import { installButtons } from './buttons';

installButtons();
await import('../recipient.js');
