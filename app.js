(function () {
  'use strict';

  const STORAGE_KEY = 'meetqr_saved_profiles_v1';

  const els = {
    form: document.getElementById('contact-form'),
    name: document.getElementById('input-name'),
    country: document.getElementById('select-country'),
    phoneCode: document.getElementById('phone-code'),
    mobile: document.getElementById('input-mobile'),
    whatsapp: document.getElementById('input-whatsapp'),
    linkedin: document.getElementById('input-linkedin'),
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
    qrFrame: document.getElementById('qr-frame'),
    qrCanvas: document.getElementById('qr-canvas'),
    statusBadge: document.getElementById('status-badge'),
    cardUidPill: document.getElementById('card-uid-pill'),
    cardFormatPill: document.getElementById('card-format-pill'),
    cardName: document.getElementById('card-name'),
    cardMobile: document.getElementById('card-mobile'),
    cardWhatsapp: document.getElementById('card-whatsapp'),
    cardLinkedin: document.getElementById('card-linkedin'),
    payloadPreview: document.getElementById('payload-preview'),
    btnDlPng: document.getElementById('btn-dl-png'),
    btnDlSvg: document.getElementById('btn-dl-svg'),
    btnDlVcf: document.getElementById('btn-dl-vcf'),
    btnCopy: document.getElementById('btn-copy'),
    btnPrint: document.getElementById('btn-print'),
    toast: document.getElementById('toast'),
    errName: document.getElementById('err-name'),
    errMobile: document.getElementById('err-mobile'),
    errWhatsapp: document.getElementById('err-whatsapp'),
    errLinkedin: document.getElementById('err-linkedin'),
  };

  const TOO_LONG = 'These details don’t fit in one QR code. Shorten them or choose another format.';

  let currentPayload = '';
  let previewRevision = 0;
  let currentVCard = '';
  let toastTimer = null;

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

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2400);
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

  function escapeVCard(val) {
    return String(val)
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  function buildVCard(data) {
    const parts = data.name.trim().split(/\s+/);
    const firstName = parts[0] || '';
    const lastName = parts.length > 1 ? parts.slice(1).join(' ') : '';
    const cleanPhone = data.mobile.replace(/[^\d+]/g, '');

    return [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVCard(data.name)}`,
      `N:${escapeVCard(lastName)};${escapeVCard(firstName)};;;`,
      `TEL;TYPE=CELL:${cleanPhone || data.mobile.trim()}`,
      `URL:${data.linkedin}`,
      `NOTE:${escapeVCard(`WhatsApp: ${data.whatsapp} | ID: ${data.uid}`)}`,
      'END:VCARD',
    ].join('\r\n');
  }

  function escapeMeCard(val) {
    return String(val).replace(/([\\;,])/g, '\\$1');
  }

  function buildMeCard(data) {
    const cleanPhone = data.mobile.replace(/[^\d+]/g, '');
    return (
      `MECARD:N:${escapeMeCard(data.name)};` +
      `TEL:${cleanPhone || data.mobile.trim()};` +
      `URL:${data.linkedin};` +
      `NOTE:${escapeMeCard(`WhatsApp ${data.whatsapp} (${data.uid})`)};;`
    );
  }

  function encodeBase64Url(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  const PRODUCTION_CARD_URL = 'https://meetqr-omega.vercel.app/card.html';

  function buildHttpsCardUrl(data) {
    const compact = JSON.stringify({
      id: data.uid,
      n: data.name,
      m: data.mobile,
      w: data.whatsapp,
      l: data.linkedin,
    });
    const encoded = encodeBase64Url(compact);
    const cardBase =
      window.location.protocol === 'https:'
        ? new URL('card.html', window.location.href).href.split('#')[0].split('?')[0]
        : PRODUCTION_CARD_URL;
    return `${cardBase}#d=${encoded}`;
  }

  function buildPayload(data, format) {
    if (format === 'https') {
      return buildHttpsCardUrl(data);
    }
    if (format === 'url') {
      return data.linkedin;
    }
    if (format === 'mecard') {
      return buildMeCard(data);
    }
    if (format === 'text') {
      return [
        `Name: ${data.name}`,
        `Mobile: ${data.mobile}`,
        `WhatsApp Name: ${data.whatsapp}`,
        `LinkedIn: ${data.linkedin}`,
        `ID: ${data.uid}`,
      ].join('\n');
    }
    if (format === 'json') {
      return JSON.stringify(
        {
          id: data.uid,
          name: data.name,
          mobile: data.mobile,
          whatsappName: data.whatsapp,
          linkedin: data.linkedin,
        },
        null,
        2
      );
    }
    return buildVCard(data);
  }

  function validateForm(showErrors) {
    const name = els.name.value.trim();
    const country = els.country.value;
    const mobile = country ? window.MeetQRContact.normalizePhone(els.mobile.value, country) : '';
    const whatsapp = els.whatsapp.value.trim();
    const linkedinRaw = els.linkedin.value.trim();
    const linkedin = window.MeetQRContact.normalizeLinkedIn(linkedinRaw);

    let valid = true;

    if (!window.MeetQRContact.safeField(name)) {
      valid = false;
      if (showErrors) els.errName.textContent = 'Please enter the individual\'s name.';
    } else {
      els.errName.textContent = '';
    }

    if (!mobile) {
      valid = false;
      if (showErrors) els.errMobile.textContent = country
        ? `Enter a valid number for the selected country (country code ${window.MeetQRContact.getCallingCode(country)}).`
        : 'Select a country to set the country code.';
    } else {
      els.errMobile.textContent = '';
    }

    if (!window.MeetQRContact.safeField(whatsapp)) {
      valid = false;
      if (showErrors) els.errWhatsapp.textContent = 'Please enter the WhatsApp name.';
    } else {
      els.errWhatsapp.textContent = '';
    }

    if (!linkedin) {
      valid = false;
      if (showErrors) {
        els.errLinkedin.textContent = 'Please enter an HTTPS LinkedIn profile URL (e.g. https://www.linkedin.com/in/username).';
      }
    } else {
      els.errLinkedin.textContent = '';
    }

    if (valid && !els.uid.value) els.uid.value = generateUniqueId();

    return {
      valid,
      data: {
        uid: els.uid.value,
        name,
        country,
        mobile,
        whatsapp,
        linkedin,
      },
    };
  }

  // Save, download, copy and print work only while the code on screen carries
  // the details in the form. reason says why there is no such code.
  function showBlockedReason(reason) {
    document.getElementById('qr-placeholder').textContent = reason;
    document.getElementById('blocked-reason').textContent =
      `${reason} Save, download, copy and print stay off until then.`;
  }

  function setExportEnabled(enabled) {
    if (enabled) document.getElementById('blocked-reason').textContent = '';
    [els.btnSaveProfile, els.btnDlPng, els.btnDlSvg, els.btnDlVcf, els.btnCopy, els.btnPrint].forEach(button => {
      const disabled = !enabled || (button === els.btnDlVcf && !currentVCard);
      if (window.MeetQRButtons) window.MeetQRButtons.setDisabled(button, disabled);
      else button.disabled = disabled;
    });
  }

  function clearPreview() {
    els.qrFrame.classList.remove('has-qr');
    els.statusBadge.textContent = 'Incomplete';
    els.statusBadge.classList.remove('active');
    els.payloadPreview.textContent = '—';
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
    document.getElementById('preview-heading').textContent = active ? 'Link QR' : 'Shareable Meeting QR';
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
      showBlockedReason('Enter your HTTPS link to see its QR code.');
      return false;
    }
    if (!renderPreview('', url)) {
      showBlockedReason('This address is too long for a QR. Try a shorter link.');
      return false;
    }
    destination.textContent = url;
    host.textContent = parsed.host;
    hostRow.hidden = false;
    return true;
  }

  function updatePreview(showErrors, generate = false) {
    const revision = ++previewRevision;
    const format = els.format.value;
    const signed = format === 'signed';
    const code = document.getElementById('badge-code');
    code.hidden = true;
    code.textContent = '';
    document.getElementById('signing-note').hidden = !signed;
    setLinkMode(format === 'custom');
    if (linkMode) return updateLinkPreview(showErrors);
    const { valid, data } = validateForm(showErrors);
    showBlockedReason('Fill in the 4 fields to generate your unique QR code.');
    const formatLabels = {
      https: 'Unsigned HTTPS',
      signed: 'Signed HTTPS',
      vcard: 'vCard 3.0',
      mecard: 'MECARD',
      url: 'LinkedIn URL',
      text: 'Plain Text',
      json: 'JSON',
    };

    els.cardUidPill.textContent = `ID: ${data.uid || '—'}`;
    els.cardFormatPill.textContent = formatLabels[format] || format;
    els.cardName.textContent = data.name || 'Your Name';
    els.cardMobile.textContent = data.mobile || '—';
    els.cardWhatsapp.textContent = data.whatsapp || '—';
    els.cardLinkedin.textContent = data.linkedin || '—';

    if (!valid || signed) {
      clearPreview();
      if (valid) {
        els.statusBadge.textContent = generate ? 'Signing…' : 'Ready to sign';
        showBlockedReason(generate ? 'Signing in this browser…'
          : 'These details aren’t signed yet. Select Generate Unique QR Code to sign them.');
        if (generate) signPreview(data, revision);
      }
      return false;
    }

    return renderPreview(buildVCard(data), buildPayload(data, format));
  }

  async function signPreview(data, revision) {
    try {
      const { sign, profileKey } = await import('./signing.js');
      const result = await sign(data, await profileKey(data.uid));
      if (revision !== previewRevision) return;
      const url = new URL('card.html', window.location.href);
      url.hash = result.hash;
      if (renderPreview(buildVCard(data), url.href, true)) {
        const code = document.getElementById('badge-code');
        code.textContent = 'Comparison code · ' + result.code;
        code.hidden = false;
      }
    } catch {
      if (revision !== previewRevision) return;
      // A signed card holds more than these fields, so if they don't fit, it can't.
      try {
        window.MeetQR.generate(data.name + data.whatsapp + data.linkedin);
      } catch {
        els.statusBadge.textContent = 'Too long';
        showBlockedReason(TOO_LONG);
        return;
      }
      els.statusBadge.textContent = 'Signing failed';
      showBlockedReason('Couldn’t sign this card. Check browser storage and HTTPS, or choose offline vCard.');
    }
  }

  function renderPreview(vcard, payload, signed = false) {
    currentVCard = vcard;
    currentPayload = payload;

    try {
      window.MeetQR.renderToCanvas(els.qrCanvas, currentPayload, {
        size: signed ? 720 : 340,
        margin: 4,
        darkColor: '#000000',
        lightColor: '#ffffff',
      });
      els.qrFrame.classList.add('has-qr');
      els.statusBadge.textContent = 'QR Ready';
      els.statusBadge.classList.add('active');
      els.payloadPreview.textContent = currentPayload;
      setExportEnabled(true);
      return true;
    } catch (err) {
      currentPayload = '';
      currentVCard = '';
      showBlockedReason(TOO_LONG);
      els.qrFrame.classList.remove('has-qr');
      els.statusBadge.textContent = 'Too long';
      els.statusBadge.classList.remove('active');
      els.payloadPreview.textContent = err.message;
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
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  function writeSavedProfiles(list) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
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
      subEl.textContent = `${p.mobile} • WA: ${p.whatsapp} • ${p.uid}`;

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
    els.whatsapp.value = profile.whatsapp;
    els.linkedin.value = profile.linkedin;
    els.uid.value = profile.uid || generateUniqueId();
    updatePreview(false);
    showToast(`Loaded ${profile.name}`);
  }

  function deleteProfile(uid) {
    writeSavedProfiles(loadSavedProfiles().filter(profile => profile.uid !== uid));
    renderSavedProfiles();
    showToast('Profile removed');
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
      showToast('Unique QR Code generated!');
    }
  });

  [els.name, els.mobile, els.whatsapp, els.linkedin, els.format, els.customUrl].forEach((input) => {
    input.addEventListener('input', () => updatePreview(false));
    input.addEventListener('change', () => updatePreview(false));
  });

  els.country.addEventListener('change', () => {
    updateCountryDisplay();
    updatePreview(true);
  });

  els.regenUid.addEventListener('click', () => {
    els.uid.value = generateUniqueId();
    updatePreview(false);
    showToast('Generated new unique ID');
  });

  els.btnSample.addEventListener('click', () => {
    if (linkMode) {
      els.customUrl.value = 'https://www.arclo.in/links';
      updatePreview(true);
      return;
    }
    els.format.value = 'vcard';
    els.name.value = 'Aarav Sharma';
    els.country.value = 'IN';
    els.mobile.value = '98765 43210';
    updateCountryDisplay();
    els.whatsapp.value = 'Aarav S.';
    els.linkedin.value = 'https://www.linkedin.com/in/aarav-sharma';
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
    els.errName.textContent = '';
    els.errMobile.textContent = '';
    els.errWhatsapp.textContent = '';
    els.errLinkedin.textContent = '';
    updatePreview(false);
  });

  els.btnSaveProfile.addEventListener('click', () => {
    if (linkMode || !currentPayload) return;
    const { valid, data } = validateForm(true);
    if (!valid) return;
    const profiles = loadSavedProfiles().filter((p) => p.uid !== data.uid);
    profiles.unshift(data);
    writeSavedProfiles(profiles.slice(0, 10));
    renderSavedProfiles();
    showToast('Profile saved locally');
  });

  els.btnDlPng.addEventListener('click', () => {
    if (!currentPayload) return;
    const filename = linkMode ? 'link-qr.png' : `${safeSlug(els.name.value)}-qr.png`;
    els.qrCanvas.toBlob((blob) => {
      if (blob) {
        downloadFile(filename, blob, 'image/png');
      }
    }, 'image/png');
  });

  els.btnDlSvg.addEventListener('click', () => {
    if (!currentPayload) return;
    const svg = window.MeetQR.renderToSVG(currentPayload, { margin: 4 });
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

  // Init
  populateCountries();
  renderSavedProfiles();
  updatePreview(false);
})();
export {};
