// Procedural demo screenshots for the fictional colour app "Palette" (SPEC 6.2).

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

const SWATCHES = [
  { name: 'Clay',  hex: '#C8553D' },
  { name: 'Ochre', hex: '#E0A458' },
  { name: 'Oat',   hex: '#EFE6D5' },
  { name: 'Moss',  hex: '#6B8F71' },
  { name: 'Fjord', hex: '#2F5D7C' },
  { name: 'Dusk',  hex: '#3C3A52' },
  { name: 'Blush', hex: '#E8B4A6' },
  { name: 'Slate', hex: '#59626B' }
];

const C = {
  bg: '#F7F6F3', card: '#FFFFFF', text: '#1B1C1E', text2: '#74777C', line: '#E6E4DF', accent: '#C8553D'
};

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fillRR(ctx, x, y, w, h, r, fill) {
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRR(ctx, x, y, w, h, r, stroke, lw) {
  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke();
}

function text(ctx, str, x, y, size, { weight = 400, color = C.text, align = 'left', font = FONT, base = 'alphabetic', track = 0 } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (track && 'letterSpacing' in ctx) ctx.letterSpacing = `${track}px`;
  ctx.fillText(str, x, y);
  if (track && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
}

function chevron(ctx, x, y, size, color, lw) {
  ctx.beginPath();
  ctx.moveTo(x - size * 0.35, y - size * 0.7);
  ctx.lineTo(x + size * 0.35, y);
  ctx.lineTo(x - size * 0.35, y + size * 0.7);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function battery(ctx, x, y, s, color, level = 0.8) {
  // x,y = right edge, vertical centre
  const w = 6.2 * s, h = 2.9 * s;
  strokeRR(ctx, x - w - 0.5 * s, y - h / 2, w, h, 0.9 * s, color, 0.28 * s);
  ctx.globalAlpha = 0.45;
  fillRR(ctx, x - 0.45 * s, y - 0.55 * s, 0.4 * s, 1.1 * s, 0.2 * s, color);
  ctx.globalAlpha = 1;
  fillRR(ctx, x - w - 0.5 * s + 0.5 * s, y - h / 2 + 0.5 * s, (w - 1.0 * s) * level, h - 1.0 * s, 0.5 * s, color);
}

function signal(ctx, x, y, s, color) {
  // x = right edge, y = baseline
  ctx.fillStyle = color;
  for (let i = 0; i < 4; i++) {
    const bh = (0.9 + i * 0.6) * s;
    fillRR(ctx, x - (4 - i) * 1.25 * s, y - bh, 0.85 * s, bh, 0.25 * s, color);
  }
}

function wifi(ctx, cx, y, s, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.55 * s;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const r = (0.9 + i * 1.15) * s;
    ctx.beginPath();
    ctx.arc(cx, y, r, -Math.PI * 0.75, -Math.PI * 0.25);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, y - 0.1 * s, 0.35 * s, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function swatchGrid(ctx, x, y, w, h, cols, rows, gap, r, list = SWATCHES) {
  const cw = (w - gap * (cols - 1)) / cols;
  const ch = (h - gap * (rows - 1)) / rows;
  list.slice(0, cols * rows).forEach((sw, i) => {
    const cx = x + (i % cols) * (cw + gap);
    const cy = y + Math.floor(i / cols) * (ch + gap);
    fillRR(ctx, cx, cy, cw, ch, r, sw.hex);
  });
  return { cw, ch };
}

function listRow(ctx, x, y, w, h, sw, s, { last = false } = {}) {
  const d = h * 0.56;
  ctx.beginPath();
  ctx.arc(x + d / 2, y + h / 2, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = sw.hex;
  ctx.fill();
  if (sw.hex === '#EFE6D5') { ctx.strokeStyle = C.line; ctx.lineWidth = 0.2 * s; ctx.stroke(); }
  text(ctx, sw.name, x + d + h * 0.32, y + h / 2, h * 0.26, { weight: 600, base: 'middle' });
  if (w > h * 5.2) text(ctx, sw.hex, x + w - h * 0.5, y + h / 2, h * 0.21, { color: C.text2, align: 'right', font: MONO, base: 'middle' });
  chevron(ctx, x + w - h * 0.12, y + h / 2, h * 0.13, '#B5B6B9', h * 0.035);
  if (!last) {
    ctx.fillStyle = C.line;
    ctx.fillRect(x + d + h * 0.32, y + h - Math.max(1, h * 0.012), w - d - h * 0.32, Math.max(1, h * 0.012));
  }
}

function tabIcon(ctx, kind, cx, cy, size, color) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = size * 0.11;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const h = size / 2;
  if (kind === 0) {
    // 2x2 grid of rounded squares
    const g = size * 0.12, q = (size - g) / 2;
    for (let i = 0; i < 4; i++) fillRR(ctx, cx - h + (i % 2) * (q + g), cy - h + Math.floor(i / 2) * (q + g), q, q, q * 0.3, color);
  } else if (kind === 1) {
    // magnifier
    ctx.beginPath(); ctx.arc(cx - size * 0.08, cy - size * 0.08, size * 0.32, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + size * 0.16, cy + size * 0.16); ctx.lineTo(cx + h * 0.9, cy + h * 0.9); ctx.stroke();
  } else if (kind === 2) {
    // drop
    ctx.beginPath();
    ctx.moveTo(cx, cy - h);
    ctx.bezierCurveTo(cx + h * 0.9, cy - h * 0.1, cx + h * 0.75, cy + h, cx, cy + h);
    ctx.bezierCurveTo(cx - h * 0.75, cy + h, cx - h * 0.9, cy - h * 0.1, cx, cy - h);
    ctx.stroke();
  } else {
    // person
    ctx.beginPath(); ctx.arc(cx, cy - size * 0.18, size * 0.2, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy + h * 1.05, size * 0.42, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  }
}

/** Portrait phone status bar: 9:41, signal, wifi, battery. cy = vertical centre, s = W / 100. */
export function drawStatusBar(ctx, W, cy, s, kind, { color = C.text, level = 0.8 } = {}) {
  const m = 5.5 * s;
  const android = kind === 'android';
  text(ctx, '9:41', android ? m : 14 * s, cy + 1.4 * s, 3.9 * s, { weight: 600, align: android ? 'left' : 'center', color });
  battery(ctx, W - m + 0.2 * s, cy, s, color, level);
  wifi(ctx, W - m - 10.2 * s, cy + 1.4 * s, s, color);
  signal(ctx, W - m - 13.8 * s, cy + 1.45 * s, s, color);
}

// ---------- phone portrait ----------
function phonePortrait(ctx, W, H, s, kind) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const m = 5.5 * s;

  // Status bar
  drawStatusBar(ctx, W, kind === 'android' ? 5.2 * s : 6.9 * s, s, kind);

  // Header
  let y = 20 * s;
  text(ctx, 'Library', m, y, 3.6 * s, { weight: 500, color: C.accent });
  // round "+" button
  ctx.beginPath(); ctx.arc(W - m - 3.6 * s, y - 1.2 * s, 3.6 * s, 0, Math.PI * 2); ctx.fillStyle = '#ECEAE5'; ctx.fill();
  ctx.strokeStyle = C.text; ctx.lineWidth = 0.5 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(W - m - 3.6 * s, y - 2.8 * s); ctx.lineTo(W - m - 3.6 * s, y + 0.4 * s);
  ctx.moveTo(W - m - 5.2 * s, y - 1.2 * s); ctx.lineTo(W - m - 2.0 * s, y - 1.2 * s); ctx.stroke();

  y = 31 * s;
  text(ctx, 'Autumn palette', m, y, 7.6 * s, { weight: 700, track: -0.15 * s });
  text(ctx, '8 colours', m, y + 5.6 * s, 3.7 * s, { color: C.text2 });

  // Hero card with 4 x 2 swatch grid
  const cardY = y + 10.5 * s;
  const cardW = W - 2 * m;
  const cardH = 58 * s;
  fillRR(ctx, m, cardY, cardW, cardH, 5 * s, C.card);
  strokeRR(ctx, m, cardY, cardW, cardH, 5 * s, C.line, 0.18 * s);
  const p = 3.2 * s;
  const gridH = cardH - 2 * p - 9 * s;
  swatchGrid(ctx, m + p, cardY + p, cardW - 2 * p, gridH, 4, 2, 2.2 * s, 2.6 * s);
  text(ctx, 'Warm earth, cool water', m + p, cardY + cardH - 4.2 * s, 3.3 * s, { weight: 600 });
  text(ctx, 'Edited today', m + cardW - p, cardY + cardH - 4.2 * s, 3.0 * s, { color: C.text2, align: 'right' });

  // Section label
  let ly = cardY + cardH + 9 * s;
  text(ctx, 'SELECTED', m, ly, 2.7 * s, { weight: 600, color: C.text2, track: 0.25 * s });
  ly += 3 * s;
  const rowH = 13.5 * s;
  fillRR(ctx, m, ly, cardW, rowH * 3 + 2 * s, 4.2 * s, C.card);
  strokeRR(ctx, m, ly, cardW, rowH * 3 + 2 * s, 4.2 * s, C.line, 0.18 * s);
  [SWATCHES[0], SWATCHES[4], SWATCHES[3]].forEach((sw, i) => {
    listRow(ctx, m + 3.2 * s, ly + s + i * rowH, cardW - 6.4 * s, rowH, sw, s, { last: i === 2 });
  });

  // Tab bar
  const tabH = 20 * s;
  const tabY = H - tabH;
  ctx.fillStyle = 'rgba(251,250,248,0.96)';
  ctx.fillRect(0, tabY, W, tabH);
  ctx.fillStyle = C.line;
  ctx.fillRect(0, tabY, W, Math.max(1, 0.15 * s));
  const labels = ['Palettes', 'Explore', 'Match', 'Profile'];
  for (let i = 0; i < 4; i++) {
    const cx = W * (i + 0.5) / 4;
    const col = i === 0 ? C.accent : '#9A9CA0';
    tabIcon(ctx, i, cx, tabY + 5.4 * s, 4.6 * s, col);
    text(ctx, labels[i], cx, tabY + 11.4 * s, 2.5 * s, { weight: 500, color: col, align: 'center' });
  }
  // Home indicator
  const hiW = kind === 'android' ? 30 * s : 36 * s;
  fillRR(ctx, (W - hiW) / 2, H - 2.6 * s - 1.3 * s, hiW, 1.3 * s, 0.65 * s, C.text);
}

// ---------- phone landscape ----------
function phoneLandscape(ctx, W, H, s, kind) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const u = H / 100; // layout in short-side units
  const mx = 9 * u; // keep clear of the island / punch-hole side
  const top = 8 * u;
  text(ctx, 'Autumn palette', mx, top + 7 * u, 8.2 * u, { weight: 700 });
  text(ctx, '8 colours', mx, top + 14 * u, 4.2 * u, { color: C.text2 });

  const gridW = W * 0.58 - mx;
  const cardY = top + 20 * u;
  const cardH = H - cardY - 9 * u;
  fillRR(ctx, mx, cardY, gridW, cardH, 4.5 * u, C.card);
  strokeRR(ctx, mx, cardY, gridW, cardH, 4.5 * u, C.line, 0.25 * u);
  const p = 3.4 * u;
  swatchGrid(ctx, mx + p, cardY + p, gridW - 2 * p, cardH - 2 * p, 4, 2, 2.4 * u, 3 * u);

  const lx = W * 0.58 + 4 * u;
  const lw = W - lx - 7 * u;
  text(ctx, 'SELECTED', lx, top + 14 * u, 3.1 * u, { weight: 600, color: C.text2, track: 0.3 * u });
  const rowH = 15.5 * u;
  const ly = cardY;
  fillRR(ctx, lx, ly, lw, cardH, 4.5 * u, C.card);
  strokeRR(ctx, lx, ly, lw, cardH, 4.5 * u, C.line, 0.25 * u);
  const rows = [SWATCHES[0], SWATCHES[4], SWATCHES[3], SWATCHES[1]];
  const n = Math.max(1, Math.min(rows.length, Math.floor((cardH - 2 * u) / rowH)));
  const rh = (cardH - 2 * u) / n;
  rows.slice(0, n).forEach((sw, i) => listRow(ctx, lx + 3.4 * u, ly + u + i * rh, lw - 6.8 * u, rh, sw, u, { last: i === n - 1 }));
  const hiW = 22 * u * 1.6;
  fillRR(ctx, (W - hiW) / 2, H - 3.2 * u, hiW, 1.4 * u, 0.7 * u, C.text);
}

// ---------- tablet / laptop ----------
function nav(ctx, x, y, w, items, active, u) {
  items.forEach((label, i) => {
    const iy = y + i * 7.4 * u;
    if (i === active) fillRR(ctx, x - 1.6 * u, iy - 4.6 * u, w, 6.6 * u, 1.8 * u, '#ECE8E1');
    fillRR(ctx, x, iy - 2.8 * u, 3 * u, 3 * u, 0.9 * u, i === active ? C.accent : '#C9C7C1');
    text(ctx, label, x + 5 * u, iy - 0.4 * u, 3 * u, { weight: i === active ? 600 : 500, color: i === active ? C.text : '#55585D' });
  });
}

function workspace(ctx, W, H, kind) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const landscape = W > H;
  const u = Math.min(W, H) / 100;
  const topInset = kind === 'laptop' ? Math.round(H * 0.0335) : (kind === 'tablet' ? 4.5 * u : 0);

  // Sidebar
  const sbW = W * 0.22;
  ctx.fillStyle = '#EFEDE8';
  ctx.fillRect(0, 0, sbW, H);
  ctx.fillStyle = C.line;
  ctx.fillRect(sbW - Math.max(1, 0.12 * u), 0, Math.max(1, 0.12 * u), H);
  const sx = 4 * u;
  const brandY = topInset + 9 * u;
  // Brand mark: four dots
  const dot = 1.5 * u;
  [SWATCHES[0], SWATCHES[1], SWATCHES[3], SWATCHES[4]].forEach((sw, i) => {
    ctx.beginPath();
    ctx.arc(sx + dot + (i % 2) * 3.4 * u, brandY - 3.6 * u + Math.floor(i / 2) * 3.4 * u, dot, 0, Math.PI * 2);
    ctx.fillStyle = sw.hex; ctx.fill();
  });
  text(ctx, 'Palette', sx + 8.6 * u, brandY, 4 * u, { weight: 700 });
  text(ctx, 'LIBRARY', sx, brandY + 10 * u, 2.2 * u, { weight: 600, color: C.text2, track: 0.25 * u });
  nav(ctx, sx + 1.6 * u, brandY + 18 * u, sbW - 2 * sx, ['Palettes', 'Collections', 'Explore', 'Match', 'Settings'], 0, u);

  // Main
  const mx = sbW + 6 * u;
  const mw = W - mx - 6 * u;
  let y = topInset + 10 * u;
  text(ctx, 'Autumn palette', mx, y, (landscape ? 6 : 5.2) * u, { weight: 700, track: -0.1 * u });
  text(ctx, '8 colours  ·  Edited today', mx, y + 5 * u, 2.8 * u, { color: C.text2 });
  // Toolbar buttons
  const bw = (landscape ? 15 : 13) * u, bh = 6 * u;
  fillRR(ctx, mx + mw - bw, y - 4.6 * u, bw, bh, bh / 2, C.text);
  text(ctx, 'Share', mx + mw - bw / 2, y - 4.6 * u + bh / 2, 2.6 * u, { weight: 600, color: '#FFFFFF', align: 'center', base: 'middle' });
  if (landscape) {
    strokeRR(ctx, mx + mw - bw * 2 - 2 * u, y - 4.6 * u, bw, bh, bh / 2, C.line, 0.25 * u);
    text(ctx, 'Export', mx + mw - bw * 1.5 - 2 * u, y - 4.6 * u + bh / 2, 2.6 * u, { weight: 600, align: 'center', base: 'middle' });
  }

  // Swatch row
  y += 11 * u;
  const gap = 1.6 * u;
  const swH = landscape ? H * 0.38 : H * 0.3;
  const sw = (mw - gap * 7) / 8;
  SWATCHES.forEach((c, i) => {
    const x = mx + i * (sw + gap);
    fillRR(ctx, x, y, sw, swH, 2.2 * u, C.card);
    strokeRR(ctx, x, y, sw, swH, 2.2 * u, C.line, 0.15 * u);
    fillRR(ctx, x + 0.9 * u, y + 0.9 * u, sw - 1.8 * u, swH - 10.5 * u, 1.6 * u, c.hex);
    const fs = Math.min(2.6 * u, sw * 0.17);
    text(ctx, c.name, x + 1.8 * u, y + swH - 5.4 * u, fs, { weight: 600 });
    text(ctx, c.hex, x + 1.8 * u, y + swH - 2.3 * u, fs * 0.82, { color: C.text2, font: MONO });
  });

  // Cards
  y += swH + 3 * u;
  const ch = H - y - 5 * u;
  const cw = (mw - 3 * u) / 2;
  // Contrast
  fillRR(ctx, mx, y, cw, ch, 2.8 * u, C.card);
  strokeRR(ctx, mx, y, cw, ch, 2.8 * u, C.line, 0.15 * u);
  text(ctx, 'Contrast', mx + 3 * u, y + 5.5 * u, 3 * u, { weight: 600 });
  const chip = Math.min(ch * 0.46, cw * 0.24);
  const ccx = mx + 3 * u + chip * 0.5, ccy = y + ch * 0.58;
  ctx.beginPath(); ctx.arc(ccx, ccy, chip / 2, 0, Math.PI * 2); ctx.fillStyle = SWATCHES[2].hex; ctx.fill();
  ctx.beginPath(); ctx.arc(ccx + chip * 0.62, ccy, chip / 2, 0, Math.PI * 2); ctx.fillStyle = SWATCHES[5].hex; ctx.fill();
  ctx.lineWidth = 0.5 * u; ctx.strokeStyle = C.card; ctx.stroke();
  const tx = ccx + chip * 1.25 + 2 * u;
  text(ctx, '9.8:1', tx, ccy - 0.2 * u, 5.2 * u, { weight: 700 });
  fillRR(ctx, tx, ccy + 2 * u, 10 * u, 4.4 * u, 2.2 * u, '#E3EEE9');
  text(ctx, 'AAA', tx + 5 * u, ccy + 4.2 * u, 2.3 * u, { weight: 700, color: '#2F6B55', align: 'center', base: 'middle' });
  // Recently used
  const rx = mx + cw + 3 * u;
  fillRR(ctx, rx, y, cw, ch, 2.8 * u, C.card);
  strokeRR(ctx, rx, y, cw, ch, 2.8 * u, C.line, 0.15 * u);
  text(ctx, 'Recently used', rx + 3 * u, y + 5.5 * u, 3 * u, { weight: 600 });
  const order = [SWATCHES[0], SWATCHES[4], SWATCHES[6], SWATCHES[3], SWATCHES[1], SWATCHES[5]];
  const rows = order.slice(0, Math.max(3, Math.min(order.length, Math.floor((ch - 10 * u) / (8.5 * u)))));
  const rh = Math.min(9 * u, (ch - 10 * u) / rows.length);
  rows.forEach((c, i) => listRow(ctx, rx + 3 * u, y + 8 * u + i * rh, cw - 6 * u, rh, c, u, { last: i === rows.length - 1 }));

  // Laptop menu bar (translucent strip under the notch)
  if (kind === 'laptop') {
    const mh = topInset;
    ctx.fillStyle = 'rgba(246,244,240,0.82)';
    ctx.fillRect(0, 0, W, mh);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, mh - 1, W, 1);
    const fs = mh * 0.42;
    let x = 2.2 * u;
    ['Palette', 'File', 'Edit', 'View', 'Window', 'Help'].forEach((m, i) => {
      text(ctx, m, x, mh / 2, fs, { weight: i === 0 ? 700 : 500, base: 'middle' });
      ctx.font = `${i === 0 ? 700 : 500} ${fs}px ${FONT}`;
      x += ctx.measureText(m).width + fs * 1.4;
    });
    text(ctx, 'Thu 9:41', W - 2.2 * u, mh / 2, fs, { weight: 500, align: 'right', base: 'middle' });
    battery(ctx, W - 2.2 * u - fs * 6.6, mh / 2, fs * 0.24, C.text);
  } else if (kind === 'tablet') {
    text(ctx, '9:41', sx, topInset * 0.62, 2.3 * u, { weight: 600 });
    battery(ctx, W - 3 * u, topInset * 0.5, 0.75 * u, C.text);
  }
}

// ---------- browser landing page ----------
function landing(ctx, W, H, s) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const m = 6 * s;
  // Nav
  const ny = 4.4 * s;
  const dot = 0.55 * s;
  [SWATCHES[0], SWATCHES[1], SWATCHES[3], SWATCHES[4]].forEach((sw, i) => {
    ctx.beginPath();
    ctx.arc(m + dot + (i % 2) * 1.25 * s, ny - 1.35 * s + Math.floor(i / 2) * 1.25 * s, dot, 0, Math.PI * 2);
    ctx.fillStyle = sw.hex; ctx.fill();
  });
  text(ctx, 'Palette', m + 3.2 * s, ny, 1.6 * s, { weight: 700, base: 'middle', track: -0.02 * s });
  let lx = W / 2 - 9 * s;
  ['Product', 'Pricing', 'Journal'].forEach((l) => {
    text(ctx, l, lx, ny, 1.15 * s, { weight: 500, color: '#4A4D52', base: 'middle', align: 'center' });
    lx += 9 * s;
  });
  text(ctx, 'Sign in', W - m - 15 * s, ny, 1.15 * s, { weight: 500, color: '#4A4D52', base: 'middle', align: 'center' });
  const bw = 10.5 * s, bh = 3.4 * s;
  fillRR(ctx, W - m - bw, ny - bh / 2, bw, bh, bh / 2, C.text);
  text(ctx, 'Get started', W - m - bw / 2, ny, 1.15 * s, { weight: 600, color: '#FFFFFF', base: 'middle', align: 'center' });

  // Hero
  const hy = 17.5 * s;
  fillRR(ctx, W / 2 - 9 * s, hy - 6.6 * s, 18 * s, 2.8 * s, 1.4 * s, '#EAE6DE');
  text(ctx, 'New: shared libraries', W / 2, hy - 5.2 * s, 1.0 * s, { weight: 600, color: '#5B5E63', align: 'center', base: 'middle' });
  text(ctx, 'Colour, organised.', W / 2, hy + 2.6 * s, 5.2 * s, { weight: 700, align: 'center', track: -0.12 * s });
  text(ctx, 'Collect, compare and share the colours behind your work, from first idea to final print.', W / 2, hy + 6.9 * s, 1.45 * s, { color: C.text2, align: 'center' });

  // Panel with overlapping swatch cards
  const py = hy + 11 * s;
  const pw = W - 2 * m;
  const ph = H - py + 4 * s; // runs off the bottom edge
  const grad = ctx.createLinearGradient(0, py, 0, py + ph);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(1, '#F1EFEA');
  fillRR(ctx, m, py, pw, ph, 2.4 * s, grad);
  strokeRR(ctx, m, py, pw, ph, 2.4 * s, C.line, 0.08 * s);
  const n = SWATCHES.length;
  const cardW = 15 * s;
  const step = (pw - 12 * s - cardW) / (n - 1);
  const top = py + 4.5 * s;
  const cardH = H - top - 1.5 * s;
  SWATCHES.forEach((c, i) => {
    const x = m + 6 * s + i * step;
    const yy = top + Math.abs(i - (n - 1) / 2) * 0.9 * s;
    ctx.save();
    ctx.shadowColor = 'rgba(20,22,30,0.16)';
    ctx.shadowBlur = 1.6 * s;
    ctx.shadowOffsetY = 0.4 * s;
    fillRR(ctx, x, yy, cardW, cardH, 1.3 * s, C.card);
    ctx.restore();
    fillRR(ctx, x + 0.6 * s, yy + 0.6 * s, cardW - 1.2 * s, cardH - 6.2 * s, 0.9 * s, c.hex);
    text(ctx, c.name, x + 1.2 * s, yy + cardH - 3.4 * s, 1.15 * s, { weight: 600 });
    text(ctx, c.hex, x + 1.2 * s, yy + cardH - 1.6 * s, 0.95 * s, { color: C.text2, font: MONO });
  });
}

/**
 * kind: 'iphone' | 'android' (phone), 'tablet', 'laptop', 'browser'. Drawn upright at lw x lh.
 */
export function makeDemoCanvas(kind, lw, lh) {
  const c = document.createElement('canvas');
  c.width = lw;
  c.height = lh;
  const ctx = c.getContext('2d');
  const s = lw / 100;
  if (kind === 'iphone' || kind === 'android' || kind === 'phone') {
    if (lw > lh) phoneLandscape(ctx, lw, lh, s, kind);
    else phonePortrait(ctx, lw, lh, s, kind);
  } else if (kind === 'tablet' || kind === 'laptop') {
    workspace(ctx, lw, lh, kind);
  } else {
    landing(ctx, lw, lh, s);
  }
  return c;
}

export function demoKindFor(device) {
  if (device.kind === 'phone') return device.id === 'android' ? 'android' : 'iphone';
  return device.kind;
}
