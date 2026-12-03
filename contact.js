// Shared validation for generator inputs and untrusted recipient-card payloads.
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

  global.MeetQRContact = {
    normalizePhone, normalizeLinkedIn, getCallingCode, splitPhone, safeField,
    getCountries: () => global.libphonenumber.getCountries(),
  };
})(typeof window !== 'undefined' ? window : globalThis);
