(async function () {
  'use strict';

  const { fromCard, buildVCard, buildText, whatsappUrl } = window.MeetQRContact;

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

  const hash = window.location.hash;
  window.addEventListener?.('hashchange', () => {
    document.getElementById('card-container').hidden = true;
    window.location.reload();
  });

  function showReadyCard() {
    document.getElementById('card-loading').hidden = true;
    document.getElementById('card-container').hidden = false;
  }

  const legacy = /^#d=([\w-]{1,4096})$/.exec(hash);
  let verified;
  let data;
  try {
    if (legacy) {
      data = fromCard(JSON.parse(decodeBase64Url(legacy[1])));
    } else if (/^#s[12]=/.test(hash)) {
      const { verify } = await import('./signing.js');
      verified = await verify(hash);
      data = fromCard(verified.contact);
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

  document.getElementById('r-uid').textContent = `ID: ${data.uid}`;
  document.getElementById('r-avatar').textContent = initials;
  document.getElementById('r-name').textContent = data.name;

  function showRow(id, text, href) {
    const value = document.getElementById(id);
    document.getElementById(`${id}-row`).hidden = !text;
    value.textContent = text;
    if (href) value.href = href;
  }
  const whatsapp = whatsappUrl(data);
  showRow('r-role', [data.title, data.company].filter(Boolean).join(', '));
  showRow('r-mobile-link', data.mobile, `tel:${data.mobile}`);
  showRow('r-email-link', data.email, `mailto:${encodeURIComponent(data.email).replace('%40', '@')}`);
  showRow('r-website-link', data.website, data.website);
  showRow('r-linkedin-link', data.linkedin, data.linkedin);
  showRow('r-whatsapp', data.whatsapp);
  document.getElementById('whatsapp-note').hidden = !whatsapp;

  for (const [id, href] of [['btn-whatsapp', whatsapp], ['btn-linkedin', data.linkedin]]) {
    const button = document.getElementById(id);
    if (href) button.href = href;
    else button.hidden = true;
  }

  document.getElementById('btn-save-contact').addEventListener('click', () => {
    const vcf = buildVCard(data);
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
    const text = buildText(data);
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
