// Says whether details fit in a QR code. It only measures: qr.js makes the codes.
(function (global) {
  'use strict';

  // The most qr.js can hold. tests/overflow.test.cjs checks that they agree.
  const MAX_BYTES = 666;
  const fits = payload => new TextEncoder().encode(payload).length <= MAX_BYTES;

  // Why a saved contact can't become the usual offline contact code, or ''.
  // Worked out when the list is drawn, never stored.
  function lengthProblem(profile) {
    const { buildPayload } = global.MeetQRContact;
    // Profiles saved before the WhatsApp choice existed always had the link.
    const data = { ...profile, whatsappLink: profile.whatsappLink !== false };
    if (fits(buildPayload(data, 'vcard'))) return '';
    return fits(buildPayload(data, 'mecard'))
      ? 'Too long to make a vCard code. MECARD still fits.' : 'Too long to make a code';
  }

  global.MeetQRCapacity = { MAX_BYTES, fits, lengthProblem };
})(typeof window !== 'undefined' ? window : globalThis);
