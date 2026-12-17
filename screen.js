// Screenshot to screen canvas / CanvasTexture (SPEC 6.1).
import * as THREE from 'three';
import { drawStatusBar } from './demo.js';

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

export const touchOnly = navigator.maxTouchPoints > 0 && !(window.matchMedia && window.matchMedia('(any-pointer: fine)').matches);
const appleTouch = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const CANVAS_AREA_CAP = appleTouch || touchOnly ? 16777216 : Infinity;

export function capArea(w, h) {
  if (w * h <= CANVAS_AREA_CAP) return { w, h };
  const k = Math.sqrt(CANVAS_AREA_CAP / (w * h));
  let cw = Math.max(1, Math.floor(w * k)), ch = Math.max(1, Math.floor(h * k));
  while (cw * ch > CANVAS_AREA_CAP) { if (cw >= ch) cw--; else ch--; }
  return { w: cw, h: ch };
}

/** Logical (upright, as the viewer sees it) target size for a device and orientation. */
export function logicalSize(device, orientation) {
  const { w, h } = device.screen.px;
  if (device.supportsLandscape && orientation === 'landscape') return { lw: h, lh: w };
  return { lw: w, lh: h };
}

export function screenAspect(device, orientation) {
  const { lw, lh } = logicalSize(device, orientation);
  return lw / lh;
}

/**
 * A full-screen Mac app sits below the notch, so capturing it gives a 16:10 image and macOS shows a
 * black strip above it. Returns that strip as a fraction of the screen height, or 0 if this is not one.
 */
export function notchStrip(device, w, h) {
  if (device.kind !== 'laptop') return 0;
  const strip = 1 - screenAspect(device, 'landscape') / (w / h);
  return strip > 0.03 && strip < 0.05 ? strip : 0;
}

function sourceSize(source) {
  return { sw: source.width, sh: source.height };
}

/**
 * Colour for a letterbox band: sample one full edge line of the source (a column for side bands,
 * a row for top and bottom bands). Use the median colour only if at least 90% of samples are within
 * 6 per channel of it; otherwise (busy edge, transparency, unreadable source) use black.
 */
const BAND_SAMPLES = 2048;
function edgeColour(source, sw, sh, edge) {
  try {
    const vertical = edge === 'left' || edge === 'right';
    const len = vertical ? sh : sw;
    const n = Math.max(1, Math.min(len, BAND_SAMPLES));
    const c = document.createElement('canvas');
    c.width = vertical ? 1 : n;
    c.height = vertical ? n : 1;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = false; // nearest: real pixels, not averages
    if (edge === 'left') x.drawImage(source, 0, 0, 1, sh, 0, 0, 1, n);
    else if (edge === 'right') x.drawImage(source, sw - 1, 0, 1, sh, 0, 0, 1, n);
    else if (edge === 'top') x.drawImage(source, 0, 0, sw, 1, 0, 0, n, 1);
    else x.drawImage(source, 0, sh - 1, sw, 1, 0, 0, n, 1);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const ch = [[], [], []];
    for (let i = 0; i < n; i++) {
      if (d[i * 4 + 3] < 250) return '#000000';
      ch[0].push(d[i * 4]); ch[1].push(d[i * 4 + 1]); ch[2].push(d[i * 4 + 2]);
    }
    const med = ch.map((a) => a.slice().sort((p, q) => p - q)[a.length >> 1]);
    let agree = 0;
    for (let i = 0; i < n; i++) {
      if (Math.abs(ch[0][i] - med[0]) <= 6 && Math.abs(ch[1][i] - med[1]) <= 6 && Math.abs(ch[2][i] - med[2]) <= 6) agree++;
    }
    return agree >= 0.9 * n ? `rgb(${med[0]},${med[1]},${med[2]})` : '#000000';
  } catch (e) {
    return '#000000';
  }
}

/**
 * Find the status bar of a portrait phone screenshot: one short band of glyphs at the left and right,
 * nothing in the middle, on a flat colour, with clear space under it. Returns null when unsure, so a
 * photo, a gradient or an app header is never painted over.
 * Result: { top, bottom } as fractions of the image height, bg (CSS colour), ink ('#000000' | '#FFFFFF').
 */
export function findStatusBar(source) {
  const { sw, sh } = sourceSize(source);
  if (!(sh > sw * 1.8)) return null;
  try {
    const k = Math.min(1, 1600 / sw);
    const w = Math.round(sw * k), full = sh * k, h = Math.round(full * 0.085);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(source, 0, 0, sw, h / k, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    c.width = c.height = 0;
    const mid = (w >> 1) * 4;
    const bg = [d[mid], d[mid + 1], d[mid + 2]];
    if (d[mid + 3] < 250) return null;
    const off = (i) => Math.max(Math.abs(d[i] - bg[0]), Math.abs(d[i + 1] - bg[1]), Math.abs(d[i + 2] - bg[2]));
    const gap = Math.max(3, Math.round(full * 0.004));
    let top = -1, bottom = -1, left = 0, right = 0, lum = 0, inkN = 0;
    for (let y = 0; y < h; y++) {
      let n = 0;
      for (let px = 0; px < w; px++) {
        const i = (y * w + px) * 4;
        if (off(i) <= 12) continue;
        const u = px / w;
        if (u > 0.36 && u < 0.64) return bottom >= 0 && y - bottom > gap ? done() : null;
        n++;
        if (u <= 0.36) left++; else right++;
        if (off(i) > 60) { lum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; inkN++; }
      }
      if (n) { if (bottom >= 0 && y - bottom > gap) return done(); if (top < 0) top = y; bottom = y; }
    }
    return bottom >= 0 && h - 1 - bottom > gap ? done() : null;

    function done() {
      const height = (bottom - top + 1) / full;
      if (top < 2 || !left || !right || !inkN || height < 0.006 || height > 0.032) return null;
      const bgLum = 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2];
      return {
        top: top / full, bottom: (bottom + 1) / full, bg: `rgb(${bg.join(',')})`,
        ink: lum / inkN > bgLum ? '#FFFFFF' : '#000000'
      };
    }
  } catch (e) {
    return null;
  }
}

/** statusBar: a findStatusBar() result to replace with a clean 9:41 bar, or null to leave the image untouched. */
export function composeScreenCanvas({ source, device, orientation, fit = 'fill', maxTextureSize = 8192, statusBar = null }) {
  const { lw, lh } = logicalSize(device, orientation);
  const rotate = lw !== device.screen.px.w; // landscape on a portrait-native device
  const { sw, sh } = sourceSize(source);
  const strip = notchStrip(device, sw, sh);
  const fill = fit !== 'fit' && !strip;
  const detail = fill ? Math.min(sw / lw, sh / lh) : Math.max(sw / lw, sh / lh);
  const cap = Math.min(8192, maxTextureSize || 8192) / Math.max(lw, lh);
  const k = Math.max(1, Math.min(detail, cap));
  const { w: cw, h: ch } = capArea(Math.round(lw * k), Math.round(lh * k));

  const canvas = document.createElement('canvas');
  canvas.width = rotate ? ch : cw;
  canvas.height = rotate ? cw : ch;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (rotate) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }

  const imageAspect = sw / sh;
  const sAspect = lw / lh;

  if (strip) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);
    const top = Math.round(strip * ch);
    ctx.drawImage(source, 0, top, cw, ch - top);
  } else if (fit === 'fit') {
    const s = Math.min(cw / sw, ch / sh);
    const dw = sw * s, dh = sh * s;
    const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);
    // Each band matches its own neighbouring edge of the image.
    if (ox >= 0.5) {
      ctx.fillStyle = edgeColour(source, sw, sh, 'left');
      ctx.fillRect(0, 0, Math.ceil(ox) + 1, ch);
      ctx.fillStyle = edgeColour(source, sw, sh, 'right');
      ctx.fillRect(Math.floor(ox + dw) - 1, 0, cw - Math.floor(ox + dw) + 1, ch);
    } else if (oy >= 0.5) {
      ctx.fillStyle = edgeColour(source, sw, sh, 'top');
      ctx.fillRect(0, 0, cw, Math.ceil(oy) + 1);
      ctx.fillStyle = edgeColour(source, sw, sh, 'bottom');
      ctx.fillRect(0, Math.floor(oy + dh) - 1, cw, ch - Math.floor(oy + dh) + 1);
    }
    ctx.drawImage(source, ox, oy, dw, dh);
  } else {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, cw, ch);
    const s = Math.max(cw / sw, ch / sh);
    const dw = sw * s, dh = sh * s;
    ctx.drawImage(source, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
  }

  if (statusBar && !rotate) {
    const s = fit === 'fit' ? Math.min(cw / sw, ch / sh) : Math.max(cw / sw, ch / sh);
    const dh = sh * s, oy = (ch - dh) / 2, unit = cw / 100;
    const y1 = oy + statusBar.bottom * dh;
    ctx.fillStyle = statusBar.bg;
    ctx.fillRect(0, 0, cw, Math.ceil(y1) + 1);
    const cy = oy + (statusBar.top + statusBar.bottom) / 2 * dh;
    drawStatusBar(ctx, cw, Math.max(cy, 3 * unit), unit, device.id === 'android' ? 'android' : 'iphone', { color: statusBar.ink, level: 1 });
  }

  return { canvas, mismatch: strip ? 0 : Math.abs(imageAspect / sAspect - 1), imageAspect, screenAspect: sAspect };
}

export function makeScreenTexture(canvas, renderer) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.needsUpdate = true;
  return tex;
}

export async function decodeImage(blob) {
  if (!blob || !ACCEPTED_TYPES.includes(blob.type)) {
    const err = new Error('unsupported');
    err.code = 'unsupported';
    throw err;
  }
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch (e) {
    return await createImageBitmap(blob);
  }
}

export async function thumbnail(source, edge = 160) {
  const k = Math.min(1, edge / Math.min(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * k));
  canvas.height = Math.max(1, Math.round(source.height * k));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
