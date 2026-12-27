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

  // The print size is the code on a MeetQR visiting card, the smallest one the
  // site prints. cards.js refuses squares under 0.4 mm. qrSize is the number of
  // squares along one side, and the white border adds four on each side.
  const CARD_CODE_MM = 30;
  const MIN_SQUARE_MM = 0.4;
  const NEXT_STEP = 4;
  function density(qrSize) {
    const cardFits = size => CARD_CODE_MM / (size + 8) >= MIN_SQUARE_MM;
    if (!cardFits(qrSize)) return { level: 3, state: 'Too small for a visiting card', note: 'The code works, but its squares would be too small there. Shorten the details, or print the code larger.' };
    if (!cardFits(qrSize + NEXT_STEP)) return { level: 2, state: 'Almost full', note: 'This works on a visiting card, but more details could make the code too dense.' };
    return { level: 1, state: 'Fits', note: 'This code works at visiting card size.' };
  }

  global.MeetQRCapacity = { MAX_BYTES, fits, lengthProblem, density };
})(typeof window !== 'undefined' ? window : globalThis);
