(function () {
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

      function parseHash() {
        const hash = window.location.hash || '';
        const match = hash.match(/d=([^&]+)/);
        if (!match) return null;
        try {
          const json = decodeBase64Url(decodeURIComponent(match[1]));
          const data = JSON.parse(json);
          if (!data || typeof data.n !== 'string' || !data.n.trim()) return null;
          const mobile = window.MeetQRContact.normalizePhone(data.m);
          const linkedin = data.l ? window.MeetQRContact.normalizeLinkedIn(data.l) : '';
          if (!mobile || (data.l && !linkedin)) return null;
          return {
            uid: data.id || 'MEET-CARD',
            name: String(data.n),
            mobile,
            whatsapp: String(data.w || ''),
            linkedin,
          };
        } catch (_) {
          return null;
        }
      }

      function showReadyCard() {
        document.getElementById('card-loading').hidden = true;
        document.getElementById('card-container').hidden = false;
      }

      const data = parseHash();
      if (!data) {
        document.getElementById('content-area').hidden = true;
        document.getElementById('error-area').hidden = false;
        showReadyCard();
        return;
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
