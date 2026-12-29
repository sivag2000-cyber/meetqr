/* Visiting card and ID card drawings, for the preview and the print PDF.
   Every card is a list of shapes in millimetres, measured from the top left
   of the finished card. The preview and the PDF both draw from this list, so
   what you see is what the print shop gets. Text becomes outlines. */
(function (root) {
  'use strict';
  const BLEED = 3, SAFE = 4;
  const INK = { hex: '#1c1b1a', cmyk: [0, 0, 0, 1] };
  // QR codes are one black everywhere: on screen, in downloads and in print.
  const BLACK = { hex: '#000000', cmyk: [0, 0, 0, 1] };
  const ALERT = { hex: '#a3123a', cmyk: [0.25, 1, 0.7, 0.2] };
  const MIN_SQUARE = 0.4;
  const GREY = { hex: '#5e5c59', cmyk: [0, 0, 0, 0.75] };
  const PALE = { hex: '#e9e7e4', cmyk: [0, 0, 0, 0.1] };
  const WHITE = { hex: '#ffffff', cmyk: [0, 0, 0, 0] };
  const PALETTE = {
    green: { name: 'Bottle green', hex: '#0b5745', cmyk: [0.9, 0.35, 0.75, 0.35], on: WHITE },
    blue: { name: 'Ink blue', hex: '#24408e', cmyk: [0.95, 0.82, 0.05, 0.05], on: WHITE },
    maroon: { name: 'Maroon', hex: '#7d1f36', cmyk: [0.25, 0.95, 0.65, 0.35], on: WHITE },
    orange: { name: 'Orange', hex: '#ff7120', cmyk: [0, 0.68, 0.95, 0], on: INK },
    black: { name: 'Black', hex: '#1c1b1a', cmyk: [0, 0, 0, 1], on: WHITE },
  };
  const ID_KINDS = {
    staff: { name: 'Staff', no: 'Staff no.', label: 'Staff' },
    student: { name: 'Student', no: 'Roll no.', label: 'Student' },
    member: { name: 'Member', no: 'Member no.', label: 'Member' },
    event: { name: 'Event pass', no: 'Pass no.', label: 'Event pass' },
  };

  // Both codes are offline contacts. s.vTel and s.iTel are the checked international
  // numbers; without a name and number there is no code yet.
  const visitPayload = (s) => s.vName && s.vTel ? root.MeetQRContact.buildVCard({
    name: s.vName, mobile: s.vTel, whatsappLink: s.vWa, company: s.vOrg, title: s.vRole,
    email: s.vEmail, website: root.MeetQRContact.normalizeWebsite(s.vWeb),
  }) : '';
  // An ID card carries the office number, never the holder's own: strangers scan lost cards.
  const idPayload = (s) => s.iName && s.iTel ? root.MeetQRContact.buildVCard({
    name: s.iName, mobile: s.iTel, workPhone: true, company: s.iOrg, title: s.iRole,
    note: s.iNo && `${ID_KINDS[s.iKind].no} ${s.iNo}`,
  }) : '';

  // What the code holds, by the label on the form.
  const CODE_FIELDS = {
    visit: { payload: visitPayload, fields: { vName: 'name', vRole: 'job title', vOrg: 'business name', vEmail: 'email', vWeb: 'website' } },
    id: { payload: idPayload, fields: { iName: 'name', iRole: 'job title, class or role', iOrg: 'organisation', iNo: 'card number' } },
  };
  // Names the longest fields that together make the code too dense for its place
  // on the card. The code isn't too dense once they are short.
  function fieldsToShorten(s, size) {
    const { payload, fields } = CODE_FIELDS[s.kind];
    const bytes = (v) => new TextEncoder().encode(payload(v)).length;
    const prints = (v) => { try { return size / (root.MeetQR.generate(payload(v)).size + 8) >= MIN_SQUARE; } catch { return false; } };
    const short = (v, key) => ({ ...v, [key]: String(v[key] || '').slice(0, 1) });
    const saves = (key) => bytes(s) - bytes(short(s, key));
    const names = [];
    let rest = s;
    for (const key of Object.keys(fields).sort((a, b) => saves(b) - saves(a))) {
      if (prints(rest)) break;
      rest = short(rest, key);
      names.push(`the ${fields[key]}`);
    }
    return names.join(', ').replace(/, (the [^,]+(?:, class or role)?)$/, ' and $1');
  }

  // The details the form requires, in the form's order. What each is called there.
  const REQUIRED = {
    visit: [['vName', 'a name'], ['vPhone', 'a mobile number']],
    id: [['iOrg', 'the organisation'], ['iName', 'a name'], ['iNo', 'a card number'], ['iPhone', 'the office phone']],
  };
  function missing(s) {
    const names = REQUIRED[s.kind].filter(([key]) => !String(s[key] || '').trim()).map(([, name]) => name);
    return names.length ? `Add ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : '';
  }
  const badPhone = (s) => s.kind === 'visit' ? s.vPhone && !s.vTel && 'Check the mobile number.' : s.iPhone && !s.iTel && 'Check the office phone.';

  // The x and y pairs in a path. Paths here use only absolute M, L, C, Q and Z.
  const PAIR = /(-?[\d.]+)[ ,]?(-?[\d.]+)/g;
  const pairsOf = (d) => [...d.matchAll(PAIR)].map(([, x, y]) => [+x, +y]);

  function maker(fonts, w, h, warn) {
    const ops = [];
    const measure = (t, size, wt) => fonts[wt].getAdvanceWidth(t, size);
    const api = {
      ops, w, h,
      // Draws a group, then moves it so that its outline sits in the middle of the finished card.
      centred(draw, axes = 'xy') {
        const start = ops.length;
        draw();
        const group = ops.slice(start);
        if (!group.length) return;
        const at = group.flatMap((o) => o.t === 'img' ? [[o.x, o.y], [o.x + o.w, o.y + o.h]] : pairsOf(o.d));
        const shift = (axis, size) => axes.includes('xy'[axis]) ? (size - Math.min(...at.map((p) => p[axis])) - Math.max(...at.map((p) => p[axis]))) / 2 : 0;
        const dx = shift(0, w), dy = shift(1, h);
        for (const o of group) {
          if (o.t === 'img') { o.x += dx; o.y += dy; } else o.d = o.d.replace(PAIR, (_, x, y) => `${+(+x + dx).toFixed(3)} ${+(+y + dy).toFixed(3)}`);
        }
      },
      rect(x, y, rw, rh, c) { ops.push({ t: 'path', d: `M${x} ${y}L${x + rw} ${y}L${x + rw} ${y + rh}L${x} ${y + rh}Z`, c }); },
      path(d, c) { ops.push({ t: 'path', d, c }); },
      img(src, x, y, iw, ih) { ops.push({ t: 'img', src, x, y, w: iw, h: ih }); },
      // Baseline text that shrinks to fit max; warns below the smallest readable size.
      text(t, x, y, size, wt, c, o = {}) {
        t = String(t || '').trim();
        if (!t) return 0;
        const f = fonts[wt];
        const bad = [...t].filter((ch) => f.charToGlyphIndex(ch) === 0);
        if (bad.length) warn(`Cards can’t print “${bad[0]}” yet. Use English letters for now.`);
        const min = Math.min(size, o.min || 2.1);
        while (o.max && size > min && measure(t, size, wt) > o.max) size -= 0.05;
        const tw = measure(t, size, wt);
        if (o.max && tw > o.max + 0.05) warn(`“${t.length > 34 ? t.slice(0, 32) + '…' : t}” is too long for this card. Shorten it.`);
        const px = o.align === 'c' ? x - tw / 2 : o.align === 'r' ? x - tw : x;
        ops.push({ t: 'path', d: f.getPath(t, px, y, size).toPathData(3), c });
        return size;
      },
      // Up to n lines, broken at spaces. Returns the y under the last line.
      lines(t, x, y, size, wt, c, o) {
        let words = String(t || '').trim().split(/\s+/).filter(Boolean), out = [], n = o.n || 2;
        while (words.length) {
          let k = 1;
          if (out.length < n - 1) while (k < words.length && measure(words.slice(0, k + 1).join(' '), size, wt) <= o.max) k++;
          else k = words.length;
          out.push(words.splice(0, k).join(' '));
        }
        out.forEach((l, i) => api.text(l, x, y + i * size * (o.lh || 1.3), size, wt, c, o));
        return y + out.length * size * (o.lh || 1.3);
      },
      // Says in the code's own place why there is no code.
      noQr(x, y, size, reason) {
        api.rect(x, y, size, size, WHITE);
        api.text('No QR code', x + size / 2, y + size * 0.36, 3.6, 800, ALERT, { align: 'c', max: size - 3 });
        api.lines(reason, x + size / 2, y + size * 0.52, 2.5, 400, INK, { align: 'c', max: size - 4, n: 4, min: 1.6 });
      },
      // Draws the code and returns true, or says why it can't and returns false.
      qr(s, x, y, size) {
        const text = CODE_FIELDS[s.kind].payload(s);
        if (!text) { api.noQr(x, y, size, [missing(s), badPhone(s)].filter(Boolean).join(' ')); return false; }
        let q;
        try { q = root.MeetQR.generate(text); } catch {
          const names = fieldsToShorten(s, size);
          warn(`There is too much text for the QR code. Shorten ${names}.`);
          api.noQr(x, y, size, `Too much text. Shorten ${names}.`);
          return false;
        }
        const n = q.size + 8, m = size / n;
        api.rect(x, y, size, size, WHITE);
        let d = '';
        for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) {
          if (q.modules[r][c] !== 1) continue;
          let e = c; while (e + 1 < q.size && q.modules[r][e + 1] === 1) e++;
          const X = (v) => +(x + (v + 4) * m).toFixed(4), Y = (v) => +(y + (v + 4) * m).toFixed(4);
          d += `M${X(c)} ${Y(r)}L${X(e + 1)} ${Y(r)}L${X(e + 1)} ${Y(r + 1)}L${X(c)} ${Y(r + 1)}Z`;
          c = e;
        }
        ops.push({ t: 'path', d, c: BLACK });
        if (m < MIN_SQUARE) {
          const bigger = s.kind === 'visit' && size < 40 && 40 / n >= MIN_SQUARE ? ' Or choose the Big QR code layout.' : '';
          warn(`The QR code is too dense to print. Shorten ${fieldsToShorten(s, size)}.${bigger}`);
        }
        return true;
      },
      // The customer's logo, or their initial in a square.
      logo(s, org, x, y, size, field, on) {
        if (s.logo) {
          const k = Math.min(size / s.logo.w, size / s.logo.h), lw = s.logo.w * k, lh = s.logo.h * k;
          api.img(s.logo.src, x + (size - lw) / 2, y + (size - lh) / 2, lw, lh);
          return;
        }
        if (!String(org).trim()) return;
        api.rect(x, y, size, size, on);
        const ch = ([...String(org).trim()][0] || ' ').toUpperCase(), fs = size * 0.78;
        api.text(ch, x + size / 2, y + size / 2 + fs * 0.35, fs, 800, field, { align: 'c' });
      },
    };
    return api;
  }

  const full = (g, c) => g.rect(-BLEED, -BLEED, g.w + 2 * BLEED, g.h + 2 * BLEED, c);

  function contactRows(g, s, x, y, max, c, step = 4.6) {
    for (const t of [s.vPhone, s.vEmail, s.vWeb]) if (t && t.trim()) { g.text(t, x, y, 2.75, 400, c, { max }); y += step; }
    if (s.vAddr) g.lines(s.vAddr, x, y, 2.75, 400, c, { max, n: 2, lh: 1.35 });
  }

  const VISIT = {
    // Full colour front with the logo and business name; everything a person needs on the back.
    bold(front, back, s, col) {
      full(front, col);
      front.centred(() => {
        const mid = front.w / 2;
        front.logo(s, s.brand, mid - 7, 0, 14, col, col.on);
        front.text(s.brand, mid, 23, 7, 800, col.on, { max: 77, min: 3.6, align: 'c' });
        front.text(s.vLine, mid, 29, 3.3, 400, col.on, { max: 77, align: 'c' });
      });
      const m = 40;
      back.centred(() => {
        back.text(s.vName, 5, 0, 5, 800, INK, { max: m, min: 3 });
        back.text(s.vRole, 5, 5, 3, 600, GREY, { max: m });
        contactRows(back, s, 5, s.vRole ? 15 : 10, m, INK);
      }, 'y');
      back.rect(47.6, -BLEED, 38 + BLEED, back.h + 2 * BLEED, col);
      back.qr(s, 51.6, 9.4, 30) && back.text('Scan to save', 66.6, 44.6, 2.9, 600, col.on, { align: 'c' });
    },
    // White front with the name and code together; colour on the back.
    clean(front, back, s, col) {
      front.logo(s, s.brand, 5, 7.5, 8, WHITE, col);
      front.text(s.brand, 15.5, 12.7, 3.2, 600, INK, { max: 32 });
      front.text(s.vName, 5, 26, 5, 800, INK, { max: 43, min: 3 });
      front.text(s.vRole, 5, 30.5, 2.9, 400, GREY, { max: 43 });
      for (const [i, t] of [s.vPhone, s.vEmail].filter((v) => v && v.trim()).entries()) front.text(t, 5, 42 + i * 4.4, 2.75, 400, INK, { max: 43 });
      front.qr(s, 49.6, 11, 32);
      full(back, col);
      const mid = back.w / 2;
      back.text(s.brand, mid, 21.5, 6.4, 800, col.on, { max: 77, min: 3.4, align: 'c' });
      back.text(s.vLine, mid, 27.5, 3.1, 400, col.on, { max: 77, align: 'c' });
      back.text(s.vAddr, mid, 42, 2.7, 400, col.on, { max: 77, align: 'c' });
      back.text(s.vWeb, mid, 46.5, 2.7, 600, col.on, { max: 77, align: 'c' });
    },
    // The biggest code: for stalls, counters and drivers.
    code(front, back, s, col) {
      front.rect(-BLEED, 35, front.w + 2 * BLEED, front.h - 35 + BLEED, col);
      front.text(s.vName, 5, 17, 6.6, 800, INK, { max: 76, min: 3.4 });
      front.text(s.vRole, 5, 23, 3.2, 400, GREY, { max: 76 });
      front.logo(s, s.brand, 5, 40, 9, col, col.on);
      front.text(s.brand, 17, s.vLine ? 43.9 : 45.8, 3.6, 800, col.on, { max: 64 });
      front.text(s.vLine, 17, 48.2, 2.7, 400, col.on, { max: 64 });
      full(back, col);
      back.rect(4, 6.5, 41, 41, WHITE);
      back.qr(s, 4.5, 7, 40) && back.lines('Scan to save my number', 49, 14, 4.5, 800, col.on, { max: 32.6, n: 2, lh: 1.15 });
      contactRows(back, s, 49, 29.5, 32.6, col.on, 4.3);
    },
  };

  function person(g, x, y, w, h, col) {
    g.rect(x, y, w, h, PALE);
    const cx = x + w / 2, r = w * 0.19, cy = y + h * 0.37, k = 0.5523 * r, sy = y + h * 0.66, sw = w * 0.36;
    g.path(`M${cx - r} ${cy}C${cx - r} ${cy - k * 1.15} ${cx - k} ${cy - r * 1.15} ${cx} ${cy - r * 1.15}C${cx + k} ${cy - r * 1.15} ${cx + r} ${cy - k * 1.15} ${cx + r} ${cy}C${cx + r} ${cy + k * 1.15} ${cx + k} ${cy + r * 1.15} ${cx} ${cy + r * 1.15}C${cx - k} ${cy + r * 1.15} ${cx - r} ${cy + k * 1.15} ${cx - r} ${cy}Z`, col);
    g.path(`M${cx - sw} ${y + h}L${cx - sw} ${sy + h * 0.14}C${cx - sw} ${sy} ${cx - sw * 0.6} ${sy} ${cx} ${sy}C${cx + sw * 0.6} ${sy} ${cx + sw} ${sy} ${cx + sw} ${sy + h * 0.14}L${cx + sw} ${y + h}Z`, col);
  }
  function photo(g, s, x, y, w, h, col) {
    if (s.photo) g.img(s.photo, x, y, w, h); else person(g, x, y, w, h, col);
  }
  const lost = (s) => s.iPhone && `If found, please call ${s.iOrg || 'us'} on ${s.iPhone}.`;
  function pairs(g, rows, x, y, max) {
    for (const [k, v] of rows) if (v && v.trim()) {
      g.text(k, x, y, 2.2, 400, GREY, { max });
      g.text(v, x, y + 3.5, 3, 600, INK, { max });
      y += 8;
    }
  }

  const ID = {
    portrait(front, back, s, col) {
      const k = ID_KINDS[s.iKind];
      front.rect(-BLEED, -BLEED, 54 + 2 * BLEED, 30 + BLEED, col);
      front.text(s.iOrg, 27, 14, 3.7, 800, col.on, { max: 46, align: 'c' });
      photo(front, s, 15.5, 18, 23, 28, col);
      front.text(s.iName, 27, 53, 4.6, 800, INK, { max: 46, min: 2.8, align: 'c' });
      front.text(s.iRole, 27, 57.5, 2.9, 400, GREY, { max: 46, align: 'c' });
      pairs(front, [[k.no, s.iNo]], 6, 66, 20);
      pairs(front, [['Valid until', s.iValid]], 30, 66, 19);
      front.rect(-BLEED, 76, 54 + 2 * BLEED, 10 + BLEED, col);
      front.text(k.label, 27, 81.4, 3.2, 600, col.on, { max: 46, align: 'c' });
      back.rect(-BLEED, -BLEED, 54 + 2 * BLEED, 11 + BLEED, col);
      back.qr(s, 11, 14, 32) && back.text('Scan for office contact', 27, 49.5, 2.9, 600, INK, { align: 'c', max: 46 });
      let y = back.lines(lost(s), 27, 56.5, 2.6, 400, INK, { max: 45, n: 3, align: 'c' });
      if (s.iAddr) y = back.lines(s.iAddr, 27, y + 1.6, 2.4, 400, GREY, { max: 45, n: 2, align: 'c' });
      back.text(s.iExtra, 27, 79, 2.8, 600, INK, { max: 45, align: 'c' });
    },
    landscape(front, back, s, col) {
      const k = ID_KINDS[s.iKind];
      front.rect(-BLEED, -BLEED, 86 + 2 * BLEED, 15 + BLEED, col);
      front.text(s.iOrg, 5, 12.6, 3.7, 800, col.on, { max: 50 });
      front.text(k.label, 81, 12.6, 3, 600, col.on, { max: 24, align: 'r' });
      photo(front, s, 5, 19.5, 23, 28, col);
      front.text(s.iName, 32, 24, 4.6, 800, INK, { max: 49, min: 2.8 });
      front.text(s.iRole, 32, 28.8, 2.9, 400, GREY, { max: 49 });
      pairs(front, [[k.no, s.iNo]], 32, 41, 23);
      pairs(front, [['Valid until', s.iValid]], 58, 41, 23);
      back.rect(-BLEED, -BLEED, 86 + 2 * BLEED, 11 + BLEED, col);
      back.qr(s, 4, 14, 32) && back.text('Scan for office contact', 40, 20, 3, 600, INK, { max: 41 });
      let y = back.lines(lost(s), 40, 26.5, 2.6, 400, INK, { max: 41, n: 3 });
      if (s.iAddr) back.lines(s.iAddr, 40, y + 1.4, 2.4, 400, GREY, { max: 41, n: 2 });
      back.text(s.iExtra, 40, 48.5, 2.8, 600, INK, { max: 41 });
    },
  };

  function build(input, fonts) {
    const s = { ...input, brand: input.vOrg || input.vName };
    const visit = s.kind === 'visit', warnings = [], warn = (m) => warnings.includes(m) || warnings.push(m);
    const [w, h] = visit ? [85.6, 54] : s.iStyle === 'portrait' ? [54, 86] : [86, 54];
    const front = maker(fonts, w, h, warn), back = maker(fonts, w, h, warn), col = PALETTE[s.color];
    (visit ? VISIT[s.vStyle] : ID[s.iStyle])(front, back, s, col);
    return { w, h, visit, radius: visit ? 0 : 3.2, front: front.ops, back: back.ops, warnings, payload: visit ? visitPayload(s) : idPayload(s) };
  }

  const e = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  function svg(card, side, guides, label) {
    const b = guides ? BLEED : 0, { w, h, radius } = card;
    const box = (i, stroke, dash) => `<rect x="${i}" y="${i}" width="${w - 2 * i}" height="${h - 2 * i}" rx="${i ? 0 : radius}" fill="none" stroke="${stroke}" stroke-width=".3" ${dash ? 'stroke-dasharray="1.4 1"' : ''}/>`;
    const ops = card[side].map((o) => o.t === 'img'
      ? `<image href="${e(o.src)}" x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="none"/>`
      : `<path d="${o.d}" fill="${o.c.hex}"/>`).join('');
    const id = 'c' + side + (guides ? 'g' : '');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-b} ${-b} ${w + 2 * b} ${h + 2 * b}" role="img" aria-label="${e(label)}"><clipPath id="${id}"><rect x="${-b}" y="${-b}" width="${w + 2 * b}" height="${h + 2 * b}" rx="${guides ? 0 : radius}"/></clipPath><g clip-path="url(#${id})"><rect x="${-b}" y="${-b}" width="${w + 2 * b}" height="${h + 2 * b}" fill="#fff"/>${ops}${guides ? box(0, '#e0004d') + box(SAFE, '#0090d9', true) : ''}</g></svg>`;
  }

  const MM = 72 / 25.4;
  // L is the pdf-lib module, passed in so the page loads it only when saving.
  async function pdf(card, mode, title, L) {
    const doc = await L.PDFDocument.create(), { w, h } = card;
    doc.setTitle(title); doc.setCreator('MeetQR'); doc.setProducer('MeetQR');
    const cache = new Map();
    const image = async (src) => {
      if (!cache.has(src)) cache.set(src, src.startsWith('data:image/png') ? await doc.embedPng(src) : await doc.embedJpg(src));
      return cache.get(src);
    };
    const paint = (c) => L.cmyk(...c.cmyk);
    // ox, oy: the finished card's top left, in mm from the page's top left.
    async function card_(page, ops, ox, oy) {
      const H = page.getHeight();
      page.pushOperators(L.pushGraphicsState(),
        L.rectangle((ox - BLEED) * MM, H - (oy + h + BLEED) * MM, (w + 2 * BLEED) * MM, (h + 2 * BLEED) * MM), L.clip(), L.endPath());
      for (const o of ops) {
        if (o.t === 'img') page.drawImage(await image(o.src), { x: (ox + o.x) * MM, y: H - (oy + o.y + o.h) * MM, width: o.w * MM, height: o.h * MM });
        else page.drawSvgPath(o.d, { x: ox * MM, y: H - oy * MM, scale: MM, color: paint(o.c), borderWidth: 0 });
      }
      page.pushOperators(L.popGraphicsState());
    }
    if (mode === 'shop') {
      for (const side of ['front', 'back']) {
        const W = (w + 2 * BLEED) * MM, H = (h + 2 * BLEED) * MM, page = doc.addPage([W, H]);
        page.setBleedBox(0, 0, W, H);
        page.setTrimBox(BLEED * MM, BLEED * MM, w * MM, h * MM);
        await card_(page, card[side], BLEED, BLEED);
      }
    } else {
      const s = sheet(card), PW = 210, PH = 297;
      for (const side of ['front', 'back']) {
        const page = doc.addPage([PW * MM, PH * MM]);
        const mark = (x1, y1, x2, y2) => page.drawLine({ start: { x: x1 * MM, y: (PH - y1) * MM }, end: { x: x2 * MM, y: (PH - y2) * MM }, thickness: 0.35, color: L.cmyk(0, 0, 0, 1) });
        // The grid is centred, so backs line up when the sheet flips on its long edge.
        for (let r = 0; r < s.rows; r++) for (let c = 0; c < s.cols; c++) await card_(page, card[side], s.x + c * (w + s.gap), s.y + r * (h + s.gap));
        const x2 = PW - s.x, y2 = PH - s.y, a = BLEED + 1, z = a + 4;
        for (let c = 0; c < s.cols; c++) for (const x of [s.x + c * (w + s.gap), s.x + c * (w + s.gap) + w]) { mark(x, s.y - z, x, s.y - a); mark(x, y2 + a, x, y2 + z); }
        for (let r = 0; r < s.rows; r++) for (const y of [s.y + r * (h + s.gap), s.y + r * (h + s.gap) + h]) { mark(s.x - z, y, s.x - a, y); mark(x2 + a, y, x2 + z, y); }
      }
    }
    return doc.save();
  }
  function sheet({ w, h }) {
    const gap = 2 * BLEED, cols = Math.floor((210 - 20 + gap) / (w + gap)), rows = Math.floor((297 - 20 + gap) / (h + gap));
    return { gap, cols, rows, n: cols * rows, x: (210 - cols * w - (cols - 1) * gap) / 2, y: (297 - rows * h - (rows - 1) * gap) / 2 };
  }

  root.MeetQRCards = { BLEED, SAFE, PALETTE, ID_KINDS, missing, build, svg, pdf, sheet };
})(typeof window !== 'undefined' ? window : globalThis);
