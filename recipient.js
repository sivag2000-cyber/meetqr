(async function () {
  'use strict';

  function decodeBase64Url(str) {
    let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function showToast(msg) {
    const toast = document.getElementById('toast');
    toast.textContent = msg;
    toast.hidden = false;
    setTimeout(() => { toast.hidden = true; }, 2400);
  }

  function escapeVCard(val) {
    return String(val)
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  const hash = window.location.hash;
  window.addEventListener?.('hashchange', () => {
    document.getElementById('card-container').hidden = true;
    window.location.reload();
  });

  function readContact(data) {
    const { normalizePhone, normalizeLinkedIn, safeField } = window.MeetQRContact;
    if (!data || !safeField(data.n) ||
      (data.w && !safeField(data.w)) || (data.id && !safeField(data.id))) return null;
    const mobile = normalizePhone(data.m);
    const linkedin = data.l ? normalizeLinkedIn(data.l) : '';
    if (!mobile || (data.l && !linkedin)) return null;
    return { uid: data.id || 'MEET-CARD', name: data.n, mobile, whatsapp: data.w || '', linkedin };
  }

  function showReadyCard() {
    document.getElementById('card-loading').hidden = true;
    document.getElementById('card-container').hidden = false;
  }

  const legacy = /^#d=([\w-]{1,4096})$/.exec(hash);
  let verified;
  let data;
  try {
    if (legacy) {
      data = readContact(JSON.parse(decodeBase64Url(legacy[1])));
    } else if (hash.startsWith('#s1=')) {
      const { verify } = await import('./signing.js');
      verified = await verify(hash);
      data = readContact(verified.contact);
    }
  } catch {
    data = null;
  }
  if (hash !== window.location.hash) return;
  if (!data) {
    if (hash && !legacy) {
      document.getElementById('error-message').textContent =
        'Couldn’t verify this card. It may be incomplete, changed or unsupported. Do not rely on it.';
    }
    document.getElementById('content-area').hidden = true;
    document.getElementById('error-area').hidden = false;
    showReadyCard();
    return;
  }

  document.getElementById('verification').textContent = verified ? 'Signature valid' : 'Unsigned card';
  document.getElementById('confirm-guide').textContent = verified
    ? 'To confirm who shared this card, compare the full code in person or call them on a number you already have.'
    : 'These details haven’t been verified. Confirm in person or call a number you already have.';
  if (verified) {
    document.getElementById('signed-details').hidden = false;
    document.getElementById('signed-date').textContent = 'Date from sender · ' + verified.date;
    document.getElementById('comparison-code').textContent = verified.code;
    document.getElementById('copy-code').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(verified.code);
        showToast('Comparison code copied');
      } catch {
        showToast('Select and copy the code above.');
      }
    });
  }

  const initials = data.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ? p[0].toUpperCase() : '')
    .join('') || '?';

  const cleanPhone = data.mobile.replace(/[^\d+]/g, '');
  const waDigits = cleanPhone.replace(/^\+/, '');

  document.getElementById('r-uid').textContent = `ID: ${data.uid}`;
  document.getElementById('r-avatar').textContent = initials;
  document.getElementById('r-name').textContent = data.name;

  const mobileLink = document.getElementById('r-mobile-link');
  mobileLink.textContent = data.mobile;
  mobileLink.href = `tel:${cleanPhone || data.mobile}`;

  document.getElementById('r-whatsapp').textContent = data.whatsapp || '—';

  const liLink = document.getElementById('r-linkedin-link');
  liLink.textContent = data.linkedin || '—';
  liLink.href = data.linkedin || '#';

  const btnWa = document.getElementById('btn-whatsapp');
  if (waDigits) {
    btnWa.href = `https://wa.me/${waDigits}`;
  } else {
    btnWa.hidden = true;
  }

  const btnLi = document.getElementById('btn-linkedin');
  if (data.linkedin) {
    btnLi.href = data.linkedin;
  } else {
    btnLi.hidden = true;
  }

  document.getElementById('btn-save-contact').addEventListener('click', () => {
    const parts = data.name.trim().split(/\s+/);
    const firstName = parts[0] || '';
    const lastName = parts.length > 1 ? parts.slice(1).join(' ') : '';
    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVCard(data.name)}`,
      `N:${escapeVCard(lastName)};${escapeVCard(firstName)};;;`,
      `TEL;TYPE=CELL:${cleanPhone || data.mobile}`,
      data.linkedin ? `URL:${data.linkedin}` : '',
      `NOTE:${escapeVCard(`WhatsApp: ${data.whatsapp} | ID: ${data.uid}`)}`,
      'END:VCARD',
    ].filter(Boolean).join('\r\n');

    const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'contact'}.vcf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Opening contact file to save...');
  });

  document.getElementById('btn-copy-all').addEventListener('click', async () => {
    const text = [
      `Name: ${data.name}`,
      `Mobile: ${data.mobile}`,
      `WhatsApp: ${data.whatsapp}`,
      `LinkedIn: ${data.linkedin}`,
      `ID: ${data.uid}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Contact details copied');
    } catch (_) {
      showToast('Could not copy automatically');
    }
  });
  showReadyCard();
})();
export {};
