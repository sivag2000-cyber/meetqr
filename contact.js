// Shared validation for generator inputs and untrusted recipient-card payloads.
(function (global) {
  'use strict';

  function normalizePhone(value) {
    if (typeof value !== 'string') return '';
    const raw = value.trim();
    // Accept common visual separators, but require an explicit country code.
    if (!/^\+[0-9 ().-]+$/.test(raw)) return '';
    const phone = raw.replace(/[ ().-]/g, '');
    return /^\+[1-9][0-9]{6,14}$/.test(phone) ? phone : '';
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

  global.MeetQRContact = { normalizePhone, normalizeLinkedIn };
})(typeof window !== 'undefined' ? window : globalThis);
