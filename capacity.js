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
  const prints = (qrSize, mm) => mm / (qrSize + 8) >= MIN_SQUARE_MM;
  function density(qrSize) {
    const cardFits = size => prints(size, CARD_CODE_MM);
    if (!cardFits(qrSize)) return { level: 3, state: 'Too small for a visiting card', note: 'The code works, but its squares would be too small there. Shorten the details, or print the code larger.' };
    if (!cardFits(qrSize + NEXT_STEP)) return { level: 2, state: 'Almost full', note: 'This works on a visiting card, but more details could make the code too dense.' };
    return { level: 1, state: 'Fits', note: 'This code works at visiting card size.' };
  }

  // The website as the visiting card form shows it.
  const cardWebsite = website => (website || '').replace(/^https?:\/\//, '').replace(/\/$/, '');

  // Whether the code on a visiting card in the Big QR code layout is large enough
  // to print. The card makes its own contact code from fewer details, so this
  // measures that code, not the one on the home page.
  const BIG_CODE_MM = 40;
  function fitsBigCode({ name, mobile, whatsappLink, company, title, email, website }) {
    const { buildVCard, normalizeWebsite } = global.MeetQRContact;
    const payload = buildVCard({ name, mobile, whatsappLink, company, title, email, website: normalizeWebsite(cardWebsite(website)) });
    return fits(payload) && prints(global.MeetQR.generate(payload).size, BIG_CODE_MM);
  }

  global.MeetQRCapacity = { MAX_BYTES, fits, lengthProblem, density, cardWebsite, fitsBigCode };
})(typeof window !== 'undefined' ? window : globalThis);
