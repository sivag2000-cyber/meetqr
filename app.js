(function () {
  'use strict';

  const STORAGE_KEY = 'meetqr_saved_profiles_v1';
  const MAX_PROFILES = 100;
  const QR_MARGIN = 4;
  const PNG_MIN_SIZE = 1200;

  const els = {
    form: document.getElementById('contact-form'),
    name: document.getElementById('input-name'),
    country: document.getElementById('select-country'),
    phoneCode: document.getElementById('phone-code'),
    mobile: document.getElementById('input-mobile'),
    whatsappLink: document.getElementById('input-whatsapp-link'),
    whatsappField: document.getElementById('whatsapp-name-field'),
    whatsapp: document.getElementById('input-whatsapp'),
    email: document.getElementById('input-email'),
    company: document.getElementById('input-company'),
    title: document.getElementById('input-title'),
    website: document.getElementById('input-website'),
    linkedin: document.getElementById('input-linkedin'),
    typeContact: document.getElementById('type-contact'),
    typeLink: document.getElementById('type-link'),
    format: document.getElementById('select-format'),
    customUrl: document.getElementById('custom-url'),
    customError: document.getElementById('err-custom-url'),
    uid: document.getElementById('input-uid'),
    regenUid: document.getElementById('btn-regen-uid'),
    btnSample: document.getElementById('btn-sample'),
    btnClear: document.getElementById('btn-clear'),
    btnSaveProfile: document.getElementById('btn-save-profile'),
    savedSection: document.getElementById('saved-section'),
    savedList: document.getElementById('saved-list'),
    previewPanel: document.getElementById('preview-panel'),
    printHint: document.getElementById('print-hint'),
    meter: document.getElementById('meter'),
    qrFrame: document.getElementById('qr-frame'),
    qrCanvas: document.getElementById('qr-canvas'),
    statusBadge: document.getElementById('status-badge'),
    cardUidPill: document.getElementById('card-uid-pill'),
    cardFormatPill: document.getElementById('card-format-pill'),
    cardName: document.getElementById('card-name'),
    payloadPreview: document.getElementById('payload-preview'),
    btnDlPng: document.getElementById('btn-dl-png'),
    btnDlSvg: document.getElementById('btn-dl-svg'),
    btnDlVcf: document.getElementById('btn-dl-vcf'),
    btnCopy: document.getElementById('btn-copy'),
    btnPrint: document.getElementById('btn-print'),
    btnVisitingCard: document.getElementById('btn-visiting-card'),
    btnBackup: document.getElementById('btn-backup'),
    btnRestore: document.getElementById('btn-restore'),
    backupFile: document.getElementById('backup-file'),
    backupStatus: document.getElementById('backup-status'),
    restoreDialog: document.getElementById('restore-dialog'),
    restoreSummary: document.getElementById('restore-summary'),
    restoreList: document.getElementById('restore-list'),
    restoreError: document.getElementById('restore-error'),
    btnRestoreConfirm: document.getElementById('btn-restore-confirm'),
    btnRestoreCancel: document.getElementById('btn-restore-cancel'),
    samePersonDialog: document.getElementById('same-person-dialog'),
    samePersonHeading: document.getElementById('same-person-heading'),
    samePersonSaved: document.getElementById('same-person-saved'),
    samePersonChanges: document.getElementById('same-person-changes'),
    samePersonLink: document.getElementById('same-person-link'),
    btnSamePersonUpdate: document.getElementById('btn-same-person-update'),
    btnSamePersonSecond: document.getElementById('btn-same-person-second'),
    btnSamePersonCancel: document.getElementById('btn-same-person-cancel'),
    toast: document.getElementById('toast'),
    toastText: document.getElementById('toast-text'),
    toastUndo: document.getElementById('toast-undo'),
    errName: document.getElementById('err-name'),
    errMobile: document.getElementById('err-mobile'),
    errEmail: document.getElementById('err-email'),
    errCompany: document.getElementById('err-company'),
    errTitle: document.getElementById('err-title'),
    errWebsite: document.getElementById('err-website'),
    errWhatsapp: document.getElementById('err-whatsapp'),
    errLinkedin: document.getElementById('err-linkedin'),
  };

  let currentPayload = '';
  // The details are fine, but the chosen format can't hold them. They can be saved.
  let tooLong = false;
  let previewRevision = 0;
  let currentVCard = '';
  // The signed card on screen: { uid, link }. It stays after a save.
  let currentSigned = null;
  // The saved contact opened with Load. Only this one can be updated.
  let openedUid = '';
  let saving = false;
  // New ID was chosen, so a saved person's ID is not used again.
  let wantsNewId = false;
  let toastTimer = null;
  let undoAction = null;

  function updateCountryDisplay() {
    els.phoneCode.textContent = window.MeetQRContact.getCallingCode(els.country.value) || '—';
    els.mobile.placeholder = els.country.value === 'IN' ? 'e.g. 98765 43210' : 'Enter your local number';
  }

  function populateCountries() {
    const names = typeof Intl.DisplayNames === 'function'
      ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
    const countries = window.MeetQRContact.getCountries().map(code => ({
      code, name: names ? names.of(code) : code,
    })).sort((a, b) => a.name.localeCompare(b.name));
    countries.forEach(({ code, name }) => {
      const option = document.createElement('option');
      option.value = code;
      option.textContent = `${name} (${window.MeetQRContact.getCallingCode(code)})`;
      els.country.appendChild(option);
    });
    els.country.value = 'IN';
    updateCountryDisplay();
  }

  function showToast(msg, undo = null) {
    els.toastText.textContent = msg;
    undoAction = undo;
    els.toastUndo.hidden = !undo;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, undo ? 10000 : msg.length > 60 ? 5000 : 2400);
  }

  function generateUniqueId() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    if (window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(8);
      window.crypto.getRandomValues(arr);
      for (let i = 0; i < arr.length; i++) {
        code += chars[arr[i] % chars.length];
      }
    } else {
      for (let i = 0; i < 8; i++) {
        code += chars[Math.floor(Math.random() * chars.length)];
      }
    }
    return `MEET-${code.slice(0, 4)}-${code.slice(4)}`;
  }

  const PRODUCTION_CARD_URL = 'https://meetqr-omega.vercel.app/card.html';

  function cardBase() {
    return window.location.protocol === 'https:'
      ? new URL('card.html', window.location.href).href.split('#')[0].split('?')[0]
      : PRODUCTION_CARD_URL;
  }

  function currentFormat() {
    return els.typeLink.checked ? 'custom' : els.format.value;
  }

  // The ID for the form's contact. A saved person whose details all match keeps
  // their ID, so the saved card is used again, unless New ID asked for another.
  // Any other contact gets an ID that no saved contact uses.
  function formId(data) {
    const current = els.uid.value;
    if (openedUid) return current;
    const saved = loadSavedProfiles();
    const { findSamePerson, changedDetails } = window.MeetQRContact;
    const match = wantsNewId ? null : findSamePerson(saved, data);
    if (match && !changedDetails(match, data).length) return match.uid;
    return current && !saved.some(profile => profile?.uid === current) ? current : generateUniqueId();
  }

  // show: true reports every problem (Generate or Save), and an input reports
  // only that field's problem once something has been entered in it.
  function validateForm(show, format) {
    const contact = window.MeetQRContact;
    const country = els.country.value;
    const text = input => input.value.trim();
    const data = {
      uid: '',
      name: text(els.name),
      country,
      mobile: country ? contact.normalizePhone(els.mobile.value, country) : '',
      whatsappLink: els.whatsappLink.checked,
      whatsapp: els.whatsappLink.checked ? text(els.whatsapp) : '',
      email: contact.normalizeEmail(els.email.value),
      company: text(els.company),
      title: text(els.title),
      website: contact.normalizeWebsite(els.website.value),
      linkedin: contact.normalizeLinkedIn(els.linkedin.value),
    };
    const plain = value => !value || contact.safeField(value);
    const checks = [
      [els.name, els.errName, contact.safeField(data.name), 'Enter a name.'],
      [els.mobile, els.errMobile, data.mobile, country
        ? `Enter a valid number for the selected country (country code ${contact.getCallingCode(country)}).`
        : 'Select a country to set the country code.'],
      [els.title, els.errTitle, plain(data.title), 'Remove the unusual characters from the job title.'],
      [els.company, els.errCompany, plain(data.company), 'Remove the unusual characters from the company.'],
      [els.email, els.errEmail, data.email || !text(els.email), 'Enter a valid email, such as name@example.com.'],
      [els.website, els.errWebsite, data.website || !text(els.website), 'Enter a valid website, such as www.example.com.'],
      [els.linkedin, els.errLinkedin, data.linkedin || (!text(els.linkedin) && format !== 'url'), text(els.linkedin)
        ? 'Enter an HTTPS LinkedIn link, such as https://www.linkedin.com/in/username.'
        : 'Enter a LinkedIn link, or choose another QR format.'],
      [els.whatsapp, els.errWhatsapp, plain(data.whatsapp), 'Remove the unusual characters from the WhatsApp name.'],
    ];
    let firstInvalid = null;
    checks.forEach(([input, error, ok, message]) => {
      if (!ok) firstInvalid ??= input;
      if (ok) {
        error.textContent = '';
        input.ariaInvalid = 'false';
      } else if (show === true || (show === input && text(input))) {
        error.textContent = message;
        input.ariaInvalid = 'true';
      }
    });

    if (!firstInvalid) els.uid.value = formId(data);
    data.uid = els.uid.value;
    return { valid: !firstInvalid, firstInvalid, hasRequired: contact.safeField(data.name) && !!data.mobile, data };
  }

  function setExportEnabled(enabled) {
    [els.btnDlPng, els.btnDlSvg, els.btnDlVcf, els.btnCopy, els.btnPrint].forEach(button => {
      const disabled = !enabled || (button === els.btnDlVcf && !currentVCard);
      if (window.MeetQRButtons) window.MeetQRButtons.setDisabled(button, disabled);
      else button.disabled = disabled;
    });
    els.btnVisitingCard.hidden = !enabled || !currentVCard;
  }

  // Hides the previous code, so it can't pass for these details.
  function showTooLong() {
    clearPreview();
    tooLong = true;
    showMeter({ level: 4, state: 'Too long to make a code', note: 'Shorten the details or choose another format. You can still save the contact.' });
    els.statusBadge.textContent = 'Error';
    document.getElementById('qr-placeholder').textContent =
      'These details are too long for one QR code, so there is nothing to download, copy or print. Shorten them or choose another format. You can still save the contact.';
  }

  function clearPreview() {
    els.qrFrame.classList.remove('has-qr');
    els.statusBadge.textContent = 'Incomplete';
    els.statusBadge.classList.remove('active');
    els.payloadPreview.textContent = '—';
    els.meter.hidden = els.printHint.hidden = true;
    currentPayload = '';
    currentVCard = '';
    setExportEnabled(false);
  }

  let linkMode = false;
  function setLinkMode(active) {
    if (active === linkMode) return;
    linkMode = active;
    const shell = document.getElementById('app-shell');
    if (active) shell.classList.add('link-mode');
    else shell.classList.remove('link-mode');
    const fields = document.getElementById('contact-fields');
    fields.hidden = fields.disabled = active;
    document.getElementById('custom-field').hidden = !active;
    els.customUrl.disabled = !active;
    els.customUrl.required = active;
    document.getElementById('custom-preview').hidden = !active;
    document.getElementById('form-heading').textContent = active ? 'Link details' : 'Contact Details';
    document.getElementById('preview-heading').textContent = active ? 'Link QR code' : 'Your QR code';
    if (!active) {
      els.customUrl.value = '';
      els.customError.textContent = '';
      document.getElementById('destination-label').textContent = '';
    }
  }

  function parseCustomLink(value) {
    const authority = /^https:\/\/([^/?#]+)/i.exec(value);
    if (!authority || authority[1].includes('@') || /[\s\\\u0000-\u001f\u007f\p{Bidi_Control}]/u.test(value)) return null;
    try {
      return new URL(value);
    } catch {
      return null;
    }
  }

  function updateLinkPreview(showErrors) {
    const url = els.customUrl.value;
    const parsed = parseCustomLink(url);
    const error = !parsed && (url || showErrors) ? 'Please enter a valid HTTPS link' : '';
    els.customError.textContent = error;
    els.customUrl.ariaInvalid = error ? 'true' : 'false';
    const destination = document.getElementById('destination-label');
    const hostRow = document.getElementById('destination-host-row');
    const host = document.getElementById('destination-host');
    hostRow.hidden = true;
    host.textContent = '';
    destination.textContent = '';
    if (!parsed) {
      clearPreview();
      document.getElementById('qr-placeholder').textContent = 'Enter your HTTPS link to see its QR code.';
      return false;
    }
    if (!renderPreview('', url)) {
      document.getElementById('qr-placeholder').textContent = 'This address is too long for a QR. Try a shorter link.';
      return false;
    }
    destination.textContent = url;
    host.textContent = parsed.host;
    hostRow.hidden = false;
    return true;
  }

  function showCardDetails(data) {
    els.cardName.textContent = data.name || 'Your Name';
    const role = [data.title, data.company].filter(Boolean).join(', ');
    const rows = {
      role, mobile: data.mobile || '—', email: data.email, website: data.website,
      linkedin: data.linkedin, whatsapp: data.whatsapp,
    };
    Object.entries(rows).forEach(([key, value]) => {
      document.getElementById(`card-${key}`).textContent = value;
      document.getElementById(`card-${key}-row`).hidden = !value;
    });
  }

  function updatePreview(showErrors, generate = false) {
    const revision = ++previewRevision;
    tooLong = false;
    const format = currentFormat();
    const signed = format === 'signed';
    showComparisonCode('');
    document.getElementById('new-code-note').hidden = true;
    currentSigned = null;
    document.getElementById('signing-note').hidden = !signed;
    setLinkMode(format === 'custom');
    if (linkMode) return updateLinkPreview(showErrors);
    els.whatsappField.hidden = !els.whatsappLink.checked;
    const { valid, firstInvalid, hasRequired, data } = validateForm(showErrors, format);
    const placeholder = document.getElementById('qr-placeholder');
    placeholder.textContent = !hasRequired
      ? 'Enter a name and mobile number to see your QR code.'
      : firstInvalid === els.linkedin && !els.linkedin.value.trim()
        ? 'Enter a LinkedIn link to use this format.'
        : 'One of the details isn’t valid yet. Check the form.';
    const formatLabels = {
      https: 'Unsigned HTTPS',
      signed: 'Signed HTTPS',
      vcard: 'Offline contact',
      mecard: 'MECARD',
      url: 'LinkedIn URL',
      text: 'Plain Text',
      json: 'JSON',
    };

    els.cardUidPill.textContent = `ID: ${data.uid || '—'}`;
    els.cardFormatPill.textContent = formatLabels[format] || format;
    showCardDetails(data);

    if (!valid || signed) {
      clearPreview();
      if (!valid && generate) firstInvalid.focus();
      if (valid) {
        els.statusBadge.textContent = generate ? 'Signing…' : 'Ready to sign';
        placeholder.textContent = generate ? 'Signing in this browser…' : 'Select Generate Unique QR Code to sign this card.';
        if (generate) showPreviewOnPhone();
        signPreview(data, revision, generate);
      }
      return false;
    }

    const { buildVCard, buildPayload } = window.MeetQRContact;
    return renderPreview(buildVCard(data), buildPayload(data, format, cardBase()));
  }

  // On narrow screens the QR sits below the form.
  function showPreviewOnPhone() {
    if (!window.matchMedia('(max-width: 860px)').matches) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    els.previewPanel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  // Worked out for this code: each square at 0.4 mm or more, and the whole code
  // at 2 cm or more. No page states a fixed size.
  function showPrintHint(qrSize) {
    const modules = qrSize + QR_MARGIN * 2;
    const minCm = Math.max(2, Math.ceil(modules * 0.04 * 2) / 2);
    const pixels = Math.ceil(PNG_MIN_SIZE / modules) * modules;
    const maxCm = Math.floor(pixels / 300 * 2.54);
    els.printHint.textContent = `Print this code at least ${minCm} cm wide, and scan a test print first. The PNG stays sharp up to ${maxCm} cm; use the SVG for anything larger.`;
    els.printHint.hidden = false;
  }

  // Whether the visiting card button opens the Big QR code layout.
  let bigCode = false;

  // No letter counts: one Tamil letter can take several characters and many bytes.
  function showMeter({ level, state, note }) {
    [1, 2, 3, 4].forEach(n => els.meter.classList[n === level ? 'add' : 'remove'](`level-${n}`));
    document.getElementById('meter-state').textContent = state;
    document.getElementById('meter-note').textContent = note;
    els.meter.hidden = false;
    // Promise a bigger code only when the card's own code prints well at that size.
    bigCode = level === 3 && Boolean(currentVCard) &&
      window.MeetQRCapacity.fitsBigCode(validateForm(false, currentFormat()).data);
    els.btnVisitingCard.textContent = bigCode
      ? 'Put it on a card with a bigger code' : 'Put these details on a visiting card';
  }

  // Ends editing of a saved contact. The details and the card stay on screen,
  // but the next save makes a new contact.
  function closeContact() {
    openedUid = '';
    els.uid.value = '';
    showEditing('');
  }

  // Call when a saved contact is deleted or replaced. A signed card and its code
  // must not stay on screen after the link they came from is gone.
  function forgetContact(uid, message) {
    const shown = currentSigned?.uid === uid;
    if (uid !== openedUid && !shown) return;
    if (uid === openedUid) closeContact();
    if (currentFormat() !== 'signed') return;
    previewRevision++;
    currentSigned = null;
    els.cardUidPill.textContent = 'ID: —';
    clearPreview();
    showComparisonCode('');
    document.getElementById('new-code-note').hidden = true;
    document.getElementById('qr-placeholder').textContent = message;
  }

  // Runs whenever the form starts on another contact.
  function showEditing(name) {
    wantsNewId = false;
    document.getElementById('editing-note').textContent = name
      ? `You opened ${name}. Update changes this saved contact. To add someone else, choose Clear first.` : '';
    const label = name ? 'Update' : 'Save Profile';
    if (window.MeetQRButtons) window.MeetQRButtons.setLabel(els.btnSaveProfile, label);
    else els.btnSaveProfile.textContent = label;
  }

  // The signed link stored with a saved contact, and whether it still holds
  // the details in the form.
  async function savedSignedCard(data) {
    const profile = loadSavedProfiles().find(({ uid }) => uid === data.uid);
    if (!profile?.signedLink || profile.needsSignedCard) return null;
    const link = profile.signedLink;
    const { checkSignedLink } = await import('./signed-link.js');
    return { link, ...await checkSignedLink(data, link) };
  }

  // Only a signed card has a comparison code. It is not the QR ID.
  function showComparisonCode(code) {
    const codeEl = document.getElementById('badge-code');
    codeEl.textContent = code;
    codeEl.hidden = document.getElementById('comparison').hidden = !code;
  }

  function showSignedCard(data, link, code) {
    if (!renderPreview(window.MeetQRContact.buildVCard(data), link)) return false;
    currentSigned = { uid: data.uid, link };
    showComparisonCode(code);
    return true;
  }

  // Unchanged details keep the link that was shared before. Only Generate signs.
  async function signPreview(data, revision, generate) {
    try {
      const saved = await savedSignedCard(data);
      if (revision !== previewRevision) return;
      if (saved?.matches) {
        showSignedCard(data, saved.link, saved.code);
        return;
      }
      if (!generate) return;
      const { sign, profileKey } = await import('./signing.js');
      const result = await sign(data, await profileKey(data.uid));
      if (revision !== previewRevision) return;
      const url = new URL('card.html', window.location.href);
      url.hash = result.hash;
      if (!showSignedCard(data, url.href, result.code)) return;
      const note = document.getElementById('new-code-note');
      if (saved?.code && saved.code !== result.code) {
        note.textContent = 'This browser doesn’t have the key that signed the saved card, so this card has a different comparison code. The saved card’s original link still works. Save this card to the contact only if you want to replace it.';
        note.hidden = false;
        return;
      }
      const profiles = loadSavedProfiles();
      const profile = profiles.find(({ uid }) => uid === data.uid);
      if (profile?.needsSignedCard) {
        note.textContent = 'If the earlier card was signed in another browser, this comparison code is different from the old one. The earlier card’s link still opens with the old details.';
        note.hidden = false;
      }
      if (profile && !window.MeetQRContact.changedDetails(profile, data).length) {
        profile.signedLink = url.href;
        delete profile.needsSignedCard;
        if (writeSavedProfiles(profiles)) renderSavedProfiles();
      }
    } catch {
      if (revision !== previewRevision) return;
      // signing.js refuses very long details. A signed card holds all of these and
      // more, so when they don't fit alone, length is the reason.
      if (!window.MeetQRCapacity.fits(Object.keys(window.MeetQRContact.DETAILS).map(key => typeof data[key] === 'string' ? data[key] : '').join(''))) {
        showTooLong();
        return;
      }
      els.statusBadge.textContent = 'Signing failed';
      document.getElementById('qr-placeholder').textContent =
        'Couldn’t sign this card. Check browser storage and HTTPS, or choose the offline contact.';
    }
  }

  function renderPreview(vcard, payload) {
    if (!window.MeetQRCapacity.fits(payload)) {
      showTooLong();
      return false;
    }
    currentVCard = vcard;
    currentPayload = payload;

    try {
      const qr = window.MeetQR.renderToCanvas(els.qrCanvas, currentPayload, {
        size: 720,
        margin: QR_MARGIN,
        darkColor: '#000000',
        lightColor: '#ffffff',
      });
      els.qrFrame.classList.add('has-qr');
      els.statusBadge.textContent = 'QR Ready';
      els.statusBadge.classList.add('active');
      els.payloadPreview.textContent = currentPayload;
      showMeter(window.MeetQRCapacity.density(qr.size));
      showPrintHint(qr.size);
      setExportEnabled(true);
      return true;
    } catch (err) {
      currentPayload = '';
      currentVCard = '';
      document.getElementById('qr-placeholder').textContent = 'Couldn’t make this QR code. Reload the page and try again.';
      els.qrFrame.classList.remove('has-qr');
      els.statusBadge.textContent = 'Error';
      els.statusBadge.classList.remove('active');
      els.payloadPreview.textContent = err.message;
      els.meter.hidden = els.printHint.hidden = true;
      setExportEnabled(false);
      return false;
    }
  }

  function downloadFile(filename, content, mimeType) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function safeSlug(name) {
    return (name || 'contact')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'contact';
  }

  function loadSavedProfiles() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function writeSavedProfiles(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch (_) {
      showToast('This browser couldn’t save the change. Its storage may be full or blocked.');
      return false;
    }
  }

  function renderSavedProfiles() {
    const profiles = loadSavedProfiles();
    if (window.MeetQRProfiles) {
      els.savedSection.hidden = false;
      window.MeetQRProfiles.render(els.savedList, profiles, { onLoad: loadProfile, onDelete: deleteProfile });
      return;
    }
    if (window.MeetQRButtons) window.MeetQRButtons.disposeWithin(els.savedList);
    els.savedList.innerHTML = '';
    if (!profiles.length) {
      els.savedSection.hidden = true;
      return;
    }
    els.savedSection.hidden = false;

    profiles.forEach((p) => {
      const li = document.createElement('li');
      li.className = 'saved-item';

      const info = document.createElement('div');
      info.className = 'saved-item-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'saved-item-name';
      nameEl.textContent = p.name;

      const subEl = document.createElement('div');
      subEl.className = 'saved-item-sub';
      subEl.textContent = [p.mobile, p.company, p.uid].filter(Boolean).join(' • ');

      info.appendChild(nameEl);
      info.appendChild(subEl);

      const actions = document.createElement('div');
      actions.className = 'saved-item-actions';

      const loadBtn = actionButton('Load', 'secondary', () => {
        loadProfile(p);
      });

      const delBtn = actionButton('Delete', 'ghost', () => {
        deleteProfile(p.uid);
      });

      actions.appendChild(loadBtn);
      actions.appendChild(delBtn);
      li.appendChild(info);
      li.appendChild(actions);
      els.savedList.appendChild(li);
    });
  }

  function loadProfile(profile) {
    els.name.value = profile.name;
    const phone = window.MeetQRContact.splitPhone(profile.mobile, profile.country);
    els.country.value = phone.country;
    els.mobile.value = phone.nationalNumber;
    updateCountryDisplay();
    // Profiles saved before these fields existed leave them undefined.
    els.whatsappLink.checked = profile.whatsappLink !== false;
    els.whatsapp.value = profile.whatsapp || '';
    els.email.value = profile.email || '';
    els.company.value = profile.company || '';
    els.title.value = profile.title || '';
    els.website.value = profile.website || '';
    els.linkedin.value = profile.linkedin || '';
    els.uid.value = profile.uid || generateUniqueId();
    openedUid = profile.uid || '';
    showEditing(openedUid && profile.name);
    updatePreview(false);
    showToast(profile.signedLink && !profile.needsSignedCard && currentFormat() !== 'signed'
      ? `Loaded ${profile.name}. For its signed link, choose Signed web card under Advanced options.`
      : `Loaded ${profile.name}`);
  }

  function deleteProfile(uid) {
    const profiles = loadSavedProfiles();
    const index = profiles.findIndex(profile => profile.uid === uid);
    if (index < 0) return;
    const [removed] = profiles.splice(index, 1);
    if (!writeSavedProfiles(profiles)) return;
    forgetContact(uid, 'Generate to sign a new card.');
    renderSavedProfiles();
    showToast(`Removed ${removed.name}`, () => {
      const current = loadSavedProfiles();
      if (!current.some(profile => profile.uid === uid)) current.splice(index, 0, removed);
      if (!writeSavedProfiles(current)) return;
      renderSavedProfiles();
      showToast(`Restored ${removed.name}`);
    });
    // The Delete button that had focus is gone, so keep Undo within reach.
    els.toastUndo.focus({ preventScroll: true });
  }

  function counted(count) {
    return `${count} contact${count === 1 ? '' : 's'}`;
  }

  async function backUpContacts() {
    const profiles = loadSavedProfiles();
    if (!profiles.length) {
      els.backupStatus.textContent = 'There are no saved contacts to back up yet.';
      return;
    }
    try {
      const { createBackup } = await import('./backup.js');
      const { text, contacts, count, skipped, dropped } = await createBackup(profiles);
      if (count) downloadFile(`meetqr-backup-${new Date().toLocaleDateString('en-CA')}.json`, text, 'application/json');
      els.backupStatus.textContent = [
        count && `Backup file made with ${counted(count)}. Check that it is in your downloads.`,
        dropped && `${dropped === 1 ? '1 signed link no longer matched its contact, so it was removed. That contact needs' : `${dropped} signed links no longer matched their contacts, so they were removed. Those contacts need`} a new signed card. Copies already shared still open.`,
        skipped && `${skipped === 1 ? '1 saved contact is' : `${skipped} saved contacts are`} damaged and not in the file.`,
      ].filter(Boolean).join(' ');
      // The saved list shows the same result as the file.
      if (dropped && JSON.stringify(loadSavedProfiles()) === JSON.stringify(profiles) &&
          writeSavedProfiles(profiles.map(profile => contacts.find(({ uid }) => uid === profile?.uid) || profile))) {
        renderSavedProfiles();
      }
    } catch {
      els.backupStatus.textContent = 'The backup could not be made. Reload the page and try again.';
    }
  }

  const RESTORE_NOTES = {
    new: '',
    same: 'Already saved',
    link: 'Already saved. This adds its signed link.',
    changed: 'Saved here with other details or another signed link. Tick to replace it.',
    copy: 'The same name and number are saved under another ID. Choose what to do.',
  };
  let restore = null;

  // Each contact in the file is skipped (''), added ('add') or put in place of a
  // saved one ('update'). updates lists saved contacts replaced under another ID.
  function restoreChoices() {
    const chosen = restore.plan.map((row, index) => ({ ...row, choice: restore.picks[index]() })).filter(({ choice }) => choice);
    const updates = new Map(chosen.filter(({ match, choice }) => match && choice === 'update').map(({ contact, match }) => [contact.uid, match.uid]));
    const targets = chosen.filter(({ choice }) => choice === 'update').map(({ existing, match }) => (existing || match).uid);
    return { contacts: chosen.map(({ contact }) => contact), updates, targets, added: chosen.length - targets.length };
  }

  function updateRestoreCount() {
    const { contacts, targets, added } = restoreChoices();
    const extra = restore.saved.length + added - MAX_PROFILES;
    els.restoreError.textContent = extra > 0
      ? `This browser holds up to ${MAX_PROFILES} contacts. Leave out ${extra} to continue.`
      : new Set(targets).size < targets.length ? 'Two contacts in this file would update the same saved contact. Choose Update for only one of them.' : '';
    window.MeetQRButtons.setDisabled(els.btnRestoreConfirm, !contacts.length || !!els.restoreError.textContent);
  }

  function showRestorePreview(contacts, backup) {
    const saved = loadSavedProfiles();
    const plan = backup.planRestore(saved, contacts);
    const picks = [];
    els.restoreList.replaceChildren(...plan.map(({ contact, existing, match, status }) => {
      const item = document.createElement('li');
      const text = document.createElement('span');
      const line = (value, tag = 'span') => {
        if (!value) return;
        const el = document.createElement(tag);
        el.textContent = value;
        text.append(el);
      };
      line(contact.name, 'strong');
      line([contact.mobile, contact.title, contact.company].filter(Boolean).join(' · '));
      line(contact.needsSignedCard && 'No signed link. Needs a new signed card.');
      line(contact.signedLink && `Signed link on ${new URL(contact.signedLink).host}`);
      line(RESTORE_NOTES[status], 'em');
      const current = existing || match;
      if (status === 'changed' || match) line(`Saved now: ${[current.name, current.mobile, current.title, current.company, match?.uid].filter(Boolean).join(' · ')}`);
      if (match) {
        const { DETAILS, changedDetails } = window.MeetQRContact;
        const changes = changedDetails(match, contact).map(key => DETAILS[key]);
        line(changes.length ? `Different: ${changes.join(', ')}` : 'All the details are the same.');
        const select = document.createElement('select');
        select.ariaLabel = `What to do with ${contact.name}`;
        select.append(...[['', 'Leave out'], ['update', 'Update the saved contact'], ['add', 'Add as a second card']].map(([value, words]) => {
          const option = document.createElement('option');
          option.value = value;
          option.textContent = words;
          return option;
        }));
        select.value = '';
        select.addEventListener('change', updateRestoreCount);
        picks.push(() => select.value);
        const row = document.createElement('div');
        row.className = 'restore-copy';
        row.append(text, select);
        item.append(row);
        return item;
      }
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = status === 'new' || status === 'link';
      box.disabled = status === 'same';
      box.addEventListener('change', updateRestoreCount);
      picks.push(() => box.checked ? (existing ? 'update' : 'add') : '');
      label.append(box, text);
      item.append(label);
      return item;
    }));
    restore = { saved, contacts, plan, picks, backup };
    const count = (...statuses) => plan.filter(({ status }) => statuses.includes(status)).length;
    els.restoreSummary.textContent = [
      `${counted(plan.length)} in this file.`,
      contacts.some(({ needsSignedCard }) => needsSignedCard) &&
        `${counted(contacts.filter(({ needsSignedCard }) => needsSignedCard).length)} without a matching signed link.`,
      count('new') && `${count('new')} new.`,
      count('same', 'link') && `${count('same', 'link')} already saved.`,
      count('changed') && `${count('changed')} saved but different.`,
      count('copy') && `${count('copy')} saved under another ID, so choose what to do with ${count('copy') === 1 ? 'it' : 'them'}.`,
      'Nothing changes until you choose Restore.',
    ].filter(Boolean).join(' ');
    updateRestoreCount();
  }

  async function openBackup(file) {
    els.backupStatus.textContent = '';
    try {
      const backup = await import('./backup.js');
      if (file.size > 5_000_000) throw new Error('This file is too large to be a MeetQR backup.');
      const contacts = await backup.readBackup(await file.text());
      if (!contacts.length) throw new Error('This backup has no contacts in it.');
      showRestorePreview(contacts, backup);
      els.restoreDialog.showModal();
    } catch (error) {
      els.backupStatus.textContent = `${error.message} Your saved contacts were not changed.`;
    }
  }

  async function restoreContacts() {
    const { saved, contacts, backup } = restore;
    const { contacts: chosen, updates, targets } = restoreChoices();
    const next = await backup.applyRestore(saved, chosen, updates);
    const current = loadSavedProfiles();
    // Another tab can save or delete a contact while the preview is open.
    if (JSON.stringify(current) !== JSON.stringify(saved)) {
      showRestorePreview(contacts, backup);
      els.restoreError.textContent = 'Your saved contacts changed in another tab. Check the list, then choose Restore again.';
      return;
    }
    if (!writeSavedProfiles(next)) {
      els.restoreError.textContent = 'This browser couldn’t save the contacts. Nothing was changed.';
      return;
    }
    const ids = new Set(chosen.flatMap(({ uid }) => [uid, updates.get(uid)]));
    const restored = next.filter(({ uid }) => ids.has(uid));
    // Contacts that never had a signed link lost nothing, so they aren't counted.
    const dropped = restored.filter(({ needsSignedCard }) => needsSignedCard).length;
    targets.forEach(uid => forgetContact(uid, 'Load the contact to see its card again.'));
    renderSavedProfiles();
    els.restoreDialog.close();
    els.backupStatus.textContent = `Restored ${counted(chosen.length)}` + (!dropped ? '.'
      : `, ${dropped} without a signed link because the old link holds other details. ${dropped === 1 ? 'It needs' : 'They need'} a new signed card.`);
  }

  function actionButton(label, style, onClick) {
    if (window.MeetQRButtons) return window.MeetQRButtons.create(label, style, onClick);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `btn btn-${style}`;
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  // Event listeners
  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (updatePreview(true, true)) {
      showPreviewOnPhone();
      showToast('Unique QR Code generated!');
    }
  });

  [els.name, els.mobile, els.whatsapp, els.email, els.company, els.title, els.website, els.linkedin,
    els.customUrl].forEach((input) => {
    input.addEventListener('input', () => updatePreview(false));
    input.addEventListener('change', () => updatePreview(input));
  });
  [els.typeContact, els.typeLink, els.format, els.whatsappLink].forEach((control) => {
    control.addEventListener('change', () => updatePreview(false));
  });
  els.toastUndo.addEventListener('click', () => undoAction?.());

  els.country.addEventListener('change', () => {
    updateCountryDisplay();
    updatePreview(els.mobile);
  });

  els.regenUid.addEventListener('click', () => {
    openedUid = '';
    showEditing('');
    wantsNewId = true;
    els.uid.value = generateUniqueId();
    updatePreview(false);
    showToast('Generated new unique ID');
  });

  // The card page reads these details once and removes them.
  els.btnVisitingCard.addEventListener('click', () => {
    const { data } = validateForm(false, currentFormat());
    try {
      sessionStorage.setItem('meetqr_card_details', JSON.stringify(bigCode ? { ...data, layout: 'code' } : data));
    } catch { /* The card page opens empty instead. */ }
    window.location.href = '/visiting-card.html';
  });

  els.btnSample.addEventListener('click', () => {
    if (linkMode) {
      els.customUrl.value = 'https://www.example.com/links';
      updatePreview(true);
      return;
    }
    els.format.value = 'vcard';
    els.name.value = 'Aarav Sharma';
    els.country.value = 'IN';
    els.mobile.value = '98765 43210';
    updateCountryDisplay();
    els.whatsappLink.checked = true;
    els.whatsapp.value = '';
    els.email.value = 'aarav@example.com';
    els.company.value = 'Example Studio';
    els.title.value = 'Product Designer';
    els.website.value = 'https://www.example.com';
    els.linkedin.value = 'https://www.linkedin.com/in/example-aarav-sharma';
    openedUid = '';
    showEditing('');
    els.uid.value = generateUniqueId();
    updatePreview(true);
    showToast('Sample profile loaded');
  });

  els.btnClear.addEventListener('click', () => {
    if (linkMode) {
      els.customUrl.value = '';
      updatePreview(false);
      return;
    }
    els.form.reset();
    els.country.value = 'IN';
    updateCountryDisplay();
    els.uid.value = '';
    openedUid = '';
    showEditing('');
    [els.errName, els.errMobile, els.errEmail, els.errCompany, els.errTitle, els.errWebsite,
      els.errLinkedin, els.errWhatsapp].forEach((error) => { error.textContent = ''; });
    [els.name, els.mobile, els.email, els.company, els.title, els.website,
      els.linkedin, els.whatsapp].forEach((input) => { input.ariaInvalid = 'false'; });
    updatePreview(false);
  });

  function askAboutSamePerson(match, data) {
    const { DETAILS, changedDetails } = window.MeetQRContact;
    const shown = (contact, key) => key === 'whatsappLink' ? (contact[key] !== false ? 'On' : 'Off') : contact[key] || 'none';
    const changes = changedDetails(match, data);
    els.samePersonHeading.textContent = `${match.name} is already saved`;
    els.samePersonSaved.textContent = `${match.name}, ${match.mobile}, is saved with the ID ${match.uid}. ` +
      (changes.length ? 'These details are different:' : 'All the details are the same, but this card has a new ID.');
    els.samePersonChanges.replaceChildren(...changes.map(key => {
      const item = document.createElement('li');
      const lines = [['strong', DETAILS[key]], ['span', `Saved: ${shown(match, key)}`], ['span', `New: ${shown(data, key)}`]];
      item.append(...lines.map(([tag, text]) => {
        const line = document.createElement(tag);
        line.textContent = text;
        return line;
      }));
      return item;
    }));
    const hasLink = !!match.signedLink && !match.needsSignedCard;
    els.samePersonLink.hidden = !hasLink;
    els.samePersonLink.textContent = !hasLink ? '' : (currentSigned?.uid === data.uid
      ? 'Updating replaces its signed link and comparison code with the ones on this card.'
      : 'Updating removes its signed link if a detail on the signed card changed.') + ' Links you already shared still open.';
    const choose = choice => () => {
      els.samePersonDialog.close();
      return saveContact(choice);
    };
    els.btnSamePersonUpdate.onclick = choose({ update: match.uid });
    els.btnSamePersonSecond.onclick = choose({ second: true });
    els.samePersonDialog.showModal();
  }

  // Save adds a contact, or updates the one that was opened. When the person is
  // already saved, it asks whether to update that contact or add a second card.
  async function saveContact({ update = '', second = false } = {}) {
    if (linkMode || saving) return;
    const { valid, firstInvalid, data } = validateForm(true);
    if (!valid) {
      firstInvalid.focus();
      return;
    }
    const target = openedUid || update;
    const updating = !!target;
    const existing = updating ? loadSavedProfiles().find((p) => p.uid === target) : undefined;
    const { findSamePerson, changedDetails } = window.MeetQRContact;
    const match = findSamePerson(loadSavedProfiles(), data, openedUid || undefined);
    if (match && !updating && !second) {
      const newCard = currentSigned?.uid === data.uid && data.uid !== match.uid;
      if (changedDetails(match, data).length || newCard) askAboutSamePerson(match, data);
      else showToast(`${data.name} is already saved with these details.`);
      return;
    }
    const shownLink = currentSigned?.uid === data.uid ? currentSigned.link : '';
    // Without a new signed card, an updated contact keeps its ID and signing key.
    if (updating && !shownLink) data.uid = target;
    const signedLink = shownLink || existing?.signedLink;
    let contact = existing?.needsSignedCard ? { ...data, needsSignedCard: true } : data;
    if (signedLink) {
      saving = true;
      try {
        const { withCheckedLink } = await import('./signed-link.js');
        contact = await withCheckedLink({ ...contact, signedLink });
      } catch {
        showToast('The contact could not be saved. Reload the page and try again.');
        return;
      } finally {
        saving = false;
      }
    }
    const saved = loadSavedProfiles();
    const profiles = saved.filter((p) => p.uid !== data.uid && p.uid !== target);
    if (profiles.length >= MAX_PROFILES) {
      showToast(`You have ${profiles.length} saved contacts, which is the limit. Delete one to save another.`);
      return;
    }
    profiles.unshift(contact);
    if (!writeSavedProfiles(profiles)) return;
    closeContact();
    renderSavedProfiles();
    const who = data.name.length > 40 ? 'this contact' : data.name;
    const problem = window.MeetQRCapacity.lengthProblem(contact);
    const length = problem ? ' The details are too long, so the contact is marked in the list.'
      : tooLong ? ' The details are too long for this format, but an offline contact code still fits.' : '';
    showToast((signedLink && !contact.signedLink
      ? `Updated ${who}. The old signed link was removed because it holds other details. Copies already shared still open.`
      : second ? `Saved a second card for ${who}. Both are marked as possible duplicates.`
        : `${updating ? 'Updated' : 'Saved'} ${who} in this browser${length && '.'}`) + length);
  }
  els.btnSaveProfile.addEventListener('click', () => saveContact());
  els.btnSamePersonCancel.addEventListener('click', () => els.samePersonDialog.close());

  els.btnBackup.addEventListener('click', backUpContacts);
  els.btnRestore.addEventListener('click', () => els.backupFile.click());
  els.backupFile.addEventListener('change', async () => {
    const [file] = els.backupFile.files;
    if (file) await openBackup(file);
    // Choosing the same file again must fire another change event.
    els.backupFile.value = '';
  });
  els.btnRestoreConfirm.addEventListener('click', restoreContacts);
  els.btnRestoreCancel.addEventListener('click', () => els.restoreDialog.close());

  els.btnDlPng.addEventListener('click', () => {
    if (!currentPayload) return;
    const filename = linkMode ? 'link-qr.png' : `${safeSlug(els.name.value)}-qr.png`;
    const canvas = document.createElement('canvas');
    window.MeetQR.renderToCanvas(canvas, currentPayload, {
      minSize: PNG_MIN_SIZE, margin: QR_MARGIN, darkColor: '#000000',
    });
    canvas.toBlob((blob) => {
      if (blob) {
        downloadFile(filename, blob, 'image/png');
      }
    }, 'image/png');
  });

  els.btnDlSvg.addEventListener('click', () => {
    if (!currentPayload) return;
    const svg = window.MeetQR.renderToSVG(currentPayload, { margin: QR_MARGIN, darkColor: '#000000' });
    const filename = linkMode ? 'link-qr.svg' : `${safeSlug(els.name.value)}-qr.svg`;
    downloadFile(filename, svg, 'image/svg+xml;charset=utf-8');
  });

  els.btnDlVcf.addEventListener('click', () => {
    if (!currentVCard) return;
    downloadFile(`${safeSlug(els.name.value)}.vcf`, currentVCard, 'text/vcard;charset=utf-8');
  });

  els.btnCopy.addEventListener('click', async () => {
    if (!currentPayload) return;
    try {
      await navigator.clipboard.writeText(currentPayload);
      showToast('Payload copied to clipboard');
    } catch (_) {
      showToast('Copy failed — use Inspect Payload below');
    }
  });

  els.btnPrint.addEventListener('click', () => {
    window.print();
  });

  // Rows saved before the check existed can hold a link with other details.
  async function flagSavedContacts() {
    const profiles = loadSavedProfiles();
    if (!profiles.some(profile => profile?.signedLink && !profile.needsSignedCard)) return;
    const { flagStaleLinks } = await import('./signed-link.js');
    const checked = await flagStaleLinks(profiles);
    const stale = new Set(profiles.filter((profile, i) => profile !== checked[i]).map(profile => JSON.stringify(profile)));
    if (!stale.size) return;
    // Something may have been saved meanwhile, so flag only rows that are unchanged.
    const current = loadSavedProfiles().map(profile =>
      stale.has(JSON.stringify(profile)) ? { ...profile, needsSignedCard: true } : profile);
    if (writeSavedProfiles(current)) renderSavedProfiles();
  }

  // Init
  populateCountries();
  renderSavedProfiles();
  updatePreview(false);
  flagSavedContacts().catch(() => { /* Save and Backup check the links again. */ });
})();
export {};
