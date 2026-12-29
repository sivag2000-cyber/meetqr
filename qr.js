/**
 * Lightweight, zero-dependency QR Code generator (Byte mode, ECC Level M).
 * Supports UTF-8 text up to ~1,000+ bytes (Versions 1 to 20).
 */
(function (global) {
  'use strict';

  // GF(256) log and exp tables for Reed-Solomon (primitive polynomial 0x11d)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      EXP[i] = EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(deg) {
    let poly = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeECC(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Uint8Array(data.length + ecCount);
    res.set(data, 0);
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          res[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return res.slice(data.length);
  }

  // Version capacity & EC block tables for Error Correction Level M (index 0: L, 1: M)
  // Format: [version, totalCodewords, ecPerBlock, [[numBlocks, dataCodewords], ...]]
  const VERSION_TABLE_M = [
    null,
    [1, 26, 10, [[1, 16]]],
    [2, 44, 16, [[1, 28]]],
    [3, 70, 26, [[1, 44]]],
    [4, 100, 18, [[2, 32]]],
    [5, 134, 24, [[2, 43]]],
    [6, 172, 16, [[4, 27]]],
    [7, 196, 18, [[4, 31]]],
    [8, 242, 22, [[2, 38], [2, 39]]],
    [9, 292, 22, [[3, 36], [2, 37]]],
    [10, 346, 26, [[4, 43], [1, 44]]],
    [11, 404, 30, [[1, 50], [4, 51]]],
    [12, 466, 22, [[6, 36], [2, 37]]],
    [13, 532, 22, [[8, 37], [1, 38]]],
    [14, 581, 24, [[4, 40], [5, 41]]],
    [15, 655, 24, [[5, 41], [5, 42]]],
    [16, 733, 28, [[7, 45], [3, 46]]],
    [17, 815, 28, [[10, 46], [1, 47]]],
    [18, 901, 26, [[9, 43], [4, 44]]],
    [19, 991, 26, [[3, 44], [11, 45]]],
    [20, 1085, 26, [[3, 41], [13, 42]]],
  ];

  // Alignment pattern center coordinates per version
  const ALIGNMENT_POSITIONS = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
    [6, 34, 62],
    [6, 26, 46, 66],
    [6, 26, 48, 70],
    [6, 26, 50, 74],
    [6, 30, 54, 78],
    [6, 30, 56, 82],
    [6, 30, 58, 86],
    [6, 34, 62, 90],
  ];

  function encodeUTF8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const utf8 = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) {
        utf8.push(c);
      } else if (c < 0x800) {
        utf8.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c < 0xd800 || c >= 0xe000) {
        utf8.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      } else {
        i++;
        c = 0x10000 + (((c & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
        utf8.push(
          0xf0 | (c >> 18),
          0x80 | ((c >> 12) & 0x3f),
          0x80 | ((c >> 6) & 0x3f),
          0x80 | (c & 0x3f)
        );
      }
    }
    return utf8;
  }

  function selectVersion(byteLen) {
    for (let v = 1; v < VERSION_TABLE_M.length; v++) {
      const entry = VERSION_TABLE_M[v];
      let dataCap = 0;
      for (const [count, dc] of entry[3]) {
        dataCap += count * dc;
      }
      const ccBits = v <= 9 ? 8 : 16;
      const headerBits = 4 + ccBits;
      const maxBytes = Math.floor((dataCap * 8 - headerBits) / 8);
      if (byteLen <= maxBytes) return v;
    }
    throw new Error('Data too long for QR Code (max 666 bytes at ECC M)');
  }

  function buildDataCodewords(bytes, version) {
    const entry = VERSION_TABLE_M[version];
    let totalData = 0;
    for (const [count, dc] of entry[3]) {
      totalData += count * dc;
    }

    const bits = [];
    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i--) {
        bits.push((val >> i) & 1);
      }
    }

    // Mode indicator: Byte = 0100 (4 bits)
    pushBits(0b0100, 4);
    // Character count indicator
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    // Payload bytes
    for (const b of bytes) {
      pushBits(b, 8);
    }
    // Terminator (up to 4 zero bits)
    const maxBits = totalData * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    // Pad to byte boundary
    while (bits.length % 8 !== 0) {
      bits.push(0);
    }
    // Pad codewords alternating 0xEC, 0x11
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (bits.length < maxBits) {
      pushBits(padBytes[padIdx % 2], 8);
      padIdx++;
    }

    const codewords = new Uint8Array(totalData);
    for (let i = 0; i < totalData; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) {
        b = (b << 1) | bits[i * 8 + j];
      }
      codewords[i] = b;
    }
    return codewords;
  }

  function interleaveBlocks(dataCodewords, version) {
    const entry = VERSION_TABLE_M[version];
    const ecPerBlock = entry[2];
    const groups = entry[3];

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;

    for (const [count, dc] of groups) {
      for (let i = 0; i < count; i++) {
        const block = dataCodewords.slice(offset, offset + dc);
        offset += dc;
        dataBlocks.push(block);
        ecBlocks.push(rsComputeECC(block, ecPerBlock));
      }
    }

    const result = [];
    const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
    for (let i = 0; i < maxDataLen; i++) {
      for (const block of dataBlocks) {
        if (i < block.length) result.push(block[i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecBlocks) {
        result.push(ec[i]);
      }
    }
    return result;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunc(r, c, val) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        modules[r][c] = val ? 1 : 0;
        isFunc[r][c] = 1;
      }
    }

    function drawFinder(top, left) {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = top + r;
          const cc = left + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          const isBorder = r === -1 || r === 7 || c === -1 || c === 7;
          const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          setFunc(rr, cc, !isBorder && (isOuter || isInner));
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const bit = i % 2 === 0;
      setFunc(6, i, bit);
      setFunc(i, 6, bit);
    }

    // Alignment patterns
    const align = ALIGNMENT_POSITIONS[version];
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        if (
          (i === 0 && j === 0) ||
          (i === 0 && j === align.length - 1) ||
          (i === align.length - 1 && j === 0)
        ) {
          continue;
        }
        const r = align[i];
        const c = align[j];
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(r + dr, c + dc, dist === 0 || dist === 2);
          }
        }
      }
    }

    // Dark module
    setFunc(size - 8, 8, true);

    // Reserve format info areas
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
      }
    }
    for (let i = size - 8; i < size; i++) {
      if (!isFunc[8][i]) setFunc(8, i, false);
      if (!isFunc[i][8]) setFunc(i, 8, false);
    }

    // Version info (version >= 7)
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) {
        rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
      }
      const bits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((bits >> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    return { size, modules, isFunc };
  }

  function placeDataBits(matrix, codewords) {
    const { size, modules, isFunc } = matrix;
    const totalBits = codewords.length * 8;
    let bitIdx = 0;
    let upward = true;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let colOffset = 0; colOffset < 2; colOffset++) {
          const c = right - colOffset;
          if (!isFunc[r][c]) {
            let bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            modules[r][c] = bit;
          }
        }
      }
      upward = !upward;
    }
  }

  function applyMask(matrix, maskId) {
    const { size, modules, isFunc } = matrix;
    const res = modules.map((row) => new Int8Array(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (isFunc[r][c]) continue;
        let invert = false;
        switch (maskId) {
          case 0: invert = (r + c) % 2 === 0; break;
          case 1: invert = r % 2 === 0; break;
          case 2: invert = c % 3 === 0; break;
          case 3: invert = (r + c) % 3 === 0; break;
          case 4: invert = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0; break;
          case 5: invert = ((r * c) % 2) + ((r * c) % 3) === 0; break;
          case 6: invert = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0; break;
          case 7: invert = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0; break;
        }
        if (invert) res[r][c] ^= 1;
      }
    }
    return res;
  }

  function writeFormatBits(grid, size, maskId) {
    // ECC Level M = 00
    const data = (0b00 << 3) | maskId;
    let rem = data;
    for (let i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    }
    const bits = ((data << 10) | rem) ^ 0x5412;

    // The matrix is indexed [row][column], not [x][y].
    for (let i = 0; i <= 5; i++) grid[i][8] = (bits >> i) & 1;
    grid[7][8] = (bits >> 6) & 1;
    grid[8][8] = (bits >> 7) & 1;
    grid[8][7] = (bits >> 8) & 1;
    for (let i = 9; i < 15; i++) grid[8][14 - i] = (bits >> i) & 1;

    for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = (bits >> i) & 1;
    for (let i = 8; i < 15; i++) grid[size - 15 + i][8] = (bits >> i) & 1;
    grid[size - 8][8] = 1;
  }

  function penaltyScore(grid, size) {
    let score = 0;
    // Rule 1: 5+ consecutive same-color modules
    for (let r = 0; r < size; r++) {
      let run = 1;
      for (let c = 1; c < size; c++) {
        if (grid[r][c] === grid[r][c - 1]) {
          run++;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    for (let c = 0; c < size; c++) {
      let run = 1;
      for (let r = 1; r < size; r++) {
        if (grid[r][c] === grid[r - 1][c]) {
          run++;
        } else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
    }
    // Rule 2: 2x2 blocks
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
          score += 3;
        }
      }
    }
    return score;
  }

  function generateQR(text) {
    const bytes = encodeUTF8(text);
    const version = selectVersion(bytes.length);
    const dataCodewords = buildDataCodewords(bytes, version);
    const allCodewords = interleaveBlocks(dataCodewords, version);
    const matrix = createMatrix(version);
    placeDataBits(matrix, allCodewords);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestGrid = null;

    for (let maskId = 0; maskId < 8; maskId++) {
      const grid = applyMask(matrix, maskId);
      writeFormatBits(grid, matrix.size, maskId);
      const sc = penaltyScore(grid, matrix.size);
      if (sc < bestScore) {
        bestScore = sc;
        bestMask = maskId;
        bestGrid = grid;
      }
    }

    return {
      version,
      size: matrix.size,
      mask: bestMask,
      modules: bestGrid,
    };
  }

  function renderToCanvas(canvas, text, options) {
    const opts = Object.assign(
      {
        size: 280,
        margin: 4,
        darkColor: '#0f172a',
        lightColor: '#ffffff',
      },
      options || {}
    );
    const qr = generateQR(text);
    const totalModules = qr.size + opts.margin * 2;
    // size is an upper limit for display; minSize is a lower limit for export.
    const scale = opts.minSize
      ? Math.ceil(opts.minSize / totalModules)
      : Math.max(1, Math.floor(opts.size / totalModules));
    const actualSize = totalModules * scale;

    canvas.width = actualSize;
    canvas.height = actualSize;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = opts.lightColor;
    ctx.fillRect(0, 0, actualSize, actualSize);

    ctx.fillStyle = opts.darkColor;
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c] === 1) {
          ctx.fillRect(
            (c + opts.margin) * scale,
            (r + opts.margin) * scale,
            scale,
            scale
          );
        }
      }
    }
    return qr;
  }

  function renderToSVG(text, options) {
    const opts = Object.assign(
      {
        margin: 4,
        darkColor: '#0f172a',
        lightColor: '#ffffff',
      },
      options || {}
    );
    const qr = generateQR(text);
    const total = qr.size + opts.margin * 2;
    let rects = '';
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.modules[r][c] === 1) {
          rects += `<rect x="${c + opts.margin}" y="${r + opts.margin}" width="1" height="1"/>`;
        }
      }
    }
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
      `<rect width="${total}" height="${total}" fill="${opts.lightColor}"/>` +
      `<g fill="${opts.darkColor}">${rects}</g>` +
      `</svg>`
    );
  }

  global.MeetQR = {
    generate: generateQR,
    renderToCanvas,
    renderToSVG,
  };
})(typeof window !== 'undefined' ? window : globalThis);
