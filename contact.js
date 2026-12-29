// Shared contact engine: validation for generator inputs and untrusted card
// payloads, plus every contact format. It needs no DOM, so a server can use it.
//
// A contact is { uid, name, mobile, whatsappLink, whatsapp, email, company,
// title, website, linkedin }. Only name and mobile are required. ID cards also
// set workPhone (the number is an office line) and note.
(function (global) {
  'use strict';

  function getCallingCode(country) {
    if (!global.libphonenumber || !global.libphonenumber.isSupportedCountry(country)) return '';
    return `+${global.libphonenumber.getCountryCallingCode(country)}`;
  }

  function normalizePhone(value, country) {
    if (typeof value !== 'string') return '';
    const raw = value.trim();
    if (country) {
      if (!getCallingCode(country) || !/^\+?[0-9 ().-]+$/.test(raw)) return '';
      const phone = global.libphonenumber.parsePhoneNumberFromString(raw, { defaultCountry: country, extract: false });
      if (!phone || !phone.isPossible() || phone.ext ||
          `+${phone.countryCallingCode}` !== getCallingCode(country) ||
          (phone.country && phone.country !== country)) return '';
      return phone.number;
    }
    // Accept common visual separators, but require an explicit country code.
    if (!/^\+[0-9 ().-]+$/.test(raw)) return '';
    const phone = raw.replace(/[ ().-]/g, '');
    return /^\+[1-9][0-9]{6,14}$/.test(phone) ? phone : '';
  }

  function splitPhone(value, preferredCountry) {
    const phone = global.libphonenumber.parsePhoneNumberFromString(value, { extract: false });
    if (!phone) return { country: '', nationalNumber: value };
    // Retain an explicitly saved region for shared calling codes when possible.
    const country = getCallingCode(preferredCountry) === `+${phone.countryCallingCode}`
      ? preferredCountry : (phone.country || '');
    return { country, nationalNumber: phone.nationalNumber };
  }

  function safeField(value) {
    return typeof value === 'string' && !!value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
  }

  function normalizeLinkedIn(value) {
    if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) return '';
    const raw = value.trim();
    if (!raw) return '';
    try {
      const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
      const host = url.hostname.toLowerCase();
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !(host === 'linkedin.com' || host.endsWith('.linkedin.com'))) return '';
      return url.href;
    } catch (_) {
      return '';
    }
  }

  function normalizeEmail(value) {
    const email = typeof value === 'string' ? value.trim() : '';
    return email.length <= 254 &&
      /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(email) ? email : '';
  }

  function normalizeWebsite(value) {
    if (typeof value !== 'string' || /[\s\\\u0000-\u001f\u007f\p{Bidi_Control}]/u.test(value.trim())) return '';
    const raw = value.trim();
    if (!raw) return '';
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (url.username || url.password || !/[^.]\.[^.]/.test(url.hostname)) return '';
      return url.href;
    } catch (_) {
      return '';
    }
  }

  function escapeVCard(value) {
    return String(value)
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  function escapeMeCard(value) {
    return String(value).replace(/([\\;,])/g, '\\$1');
  }

  function whatsappUrl(data) {
    return data.whatsappLink ? `https://wa.me/${data.mobile.replace(/\D/g, '')}` : '';
  }

  function buildVCard(data) {
    const [firstName = '', ...rest] = data.name.trim().split(/\s+/);
    // Plain URL lines: some scanners ignore grouped ones such as item1.URL.
    return [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVCard(data.name)}`,
      `N:${escapeVCard(rest.join(' '))};${escapeVCard(firstName)};;;`,
      data.company && `ORG:${escapeVCard(data.company)}`,
      data.title && `TITLE:${escapeVCard(data.title)}`,
      `TEL;TYPE=${data.workPhone ? 'WORK' : 'CELL'}:${data.mobile}`,
      data.email && `EMAIL:${escapeVCard(data.email)}`,
      data.website && `URL:${data.website}`,
      data.linkedin && `URL:${data.linkedin}`,
      whatsappUrl(data) && `URL:${whatsappUrl(data)}`,
      data.whatsapp && `NOTE:${escapeVCard(`WhatsApp: ${data.whatsapp}`)}`,
      data.note && `NOTE:${escapeVCard(data.note)}`,
      'END:VCARD',
    ].filter(Boolean).join('\r\n');
  }

  function buildMeCard(data) {
    // MECARD has no job title field, so the title goes in the note.
    const note = [data.title, data.whatsapp && `WhatsApp: ${data.whatsapp}`].filter(Boolean).join(' | ');
    return 'MECARD:' + [
      ['N', data.name], ['ORG', data.company], ['TEL', data.mobile], ['EMAIL', data.email],
      ['URL', data.website], ['URL', data.linkedin], ['URL', whatsappUrl(data)], ['NOTE', note],
    ].filter(([, value]) => value).map(([key, value]) => `${key}:${escapeMeCard(value)};`).join('') + ';';
  }

  function buildText(data) {
    return [
      ['Name', data.name], ['Job title', data.title], ['Company', data.company],
      ['Mobile', data.mobile], ['Email', data.email], ['Website', data.website],
      ['LinkedIn', data.linkedin], ['WhatsApp name', data.whatsapp], ['WhatsApp', whatsappUrl(data)],
      ['ID', data.uid],
    ].filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n');
  }

  function buildJson(data) {
    return JSON.stringify({
      id: data.uid,
      name: data.name,
      mobile: data.mobile,
      company: data.company || undefined,
      jobTitle: data.title || undefined,
      email: data.email || undefined,
      website: data.website || undefined,
      linkedin: data.linkedin || undefined,
      whatsappName: data.whatsapp || undefined,
      whatsappLink: whatsappUrl(data) || undefined,
    }, null, 2);
  }

  // Compact web-card fields. Cards made before wa existed always offered
  // WhatsApp, so only an explicit 0 turns it off.
  function toCard(data) {
    return {
      id: data.uid,
      n: data.name,
      m: data.mobile,
      w: data.whatsapp || undefined,
      l: data.linkedin || undefined,
      e: data.email || undefined,
      o: data.company || undefined,
      t: data.title || undefined,
      u: data.website || undefined,
      wa: data.whatsappLink ? undefined : 0,
    };
  }

  // Returns null when any supplied field fails validation.
  function fromCard(card) {
    if (!card || !safeField(card.n) || [card.id, card.w, card.o, card.t].some(v => v && !safeField(v))) return null;
    const data = {
      uid: card.id || 'MEET-CARD', name: card.n, mobile: normalizePhone(card.m),
      whatsapp: card.w || '', whatsappLink: card.wa !== 0, company: card.o || '', title: card.t || '',
      email: normalizeEmail(card.e), website: normalizeWebsite(card.u), linkedin: normalizeLinkedIn(card.l),
    };
    if (!data.mobile || (card.e && !data.email) || (card.u && !data.website) || (card.l && !data.linkedin)) return null;
    return data;
  }

  function buildCardUrl(data, cardBase) {
    const bytes = new TextEncoder().encode(JSON.stringify(toCard(data)));
    const encoded = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${cardBase}#d=${encoded}`;
  }

  function buildPayload(data, format, cardBase) {
    if (format === 'https') return buildCardUrl(data, cardBase);
    if (format === 'url') return data.linkedin;
    if (format === 'mecard') return buildMeCard(data);
    if (format === 'text') return buildText(data);
    if (format === 'json') return buildJson(data);
    return buildVCard(data);
  }

  // The details of a saved contact, and what to call them.
  const DETAILS = {
    name: 'Name', country: 'Country', mobile: 'Mobile', whatsapp: 'WhatsApp name', whatsappLink: 'WhatsApp link',
    email: 'Email', company: 'Company', title: 'Job title', website: 'Website', linkedin: 'LinkedIn',
  };

  // Lists the details that differ. Contacts saved by older versions leave out newer fields.
  function changedDetails(a, b) {
    return Object.keys(DETAILS).filter(key => key === 'whatsappLink'
      ? (a[key] !== false) !== (b[key] !== false) : (a[key] || '') !== (b[key] || ''));
  }

  // One person is one name with one mobile number. People can share either one.
  function samePerson(a, b) {
    const name = value => String(value || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
    const digits = value => String(value || '').replace(/\D/g, '');
    return name(a.name) === name(b.name) && digits(a.mobile) === digits(b.mobile);
  }

  // The saved contact for the same person. With several, prefer the one with the
  // same details, then the one with a signed link.
  function findSamePerson(list, data, exceptUid) {
    const score = contact => (changedDetails(contact, data).length ? 0 : 2) + (contact.signedLink && !contact.needsSignedCard ? 1 : 0);
    return list.filter(contact => contact && contact.uid && contact.uid !== exceptUid && samePerson(contact, data))
      .sort((a, b) => score(b) - score(a))[0];
  }

  // The IDs of contacts that share a name and number with another one.
  function findDuplicates(list) {
    return new Set(list.filter(contact => findSamePerson(list, contact, contact.uid)).map(({ uid }) => uid));
  }

  global.MeetQRContact = {
    normalizePhone, normalizeLinkedIn, normalizeEmail, normalizeWebsite, getCallingCode, splitPhone, safeField,
    DETAILS, changedDetails, samePerson, findSamePerson, findDuplicates, whatsappUrl, buildVCard, buildText, buildPayload, fromCard,
    getCountries: () => global.libphonenumber.getCountries(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
