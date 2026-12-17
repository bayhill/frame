// Screenshot to screen canvas / CanvasTexture (SPEC 6.1).
import * as THREE from 'three';

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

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

export function composeScreenCanvas({ source, device, orientation, fit = 'fill', maxTextureSize = 8192 }) {
  const { lw, lh } = logicalSize(device, orientation);
  const rotate = lw !== device.screen.px.w; // landscape on a portrait-native device
  const { sw, sh } = sourceSize(source);
  const cap = Math.min(8192, maxTextureSize || 8192) / Math.max(lw, lh);
  const k = Math.max(1, Math.min(Math.max(sw / lw, sh / lh), cap));
  const cw = Math.round(lw * k), ch = Math.round(lh * k); // logical composition size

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

  if (fit === 'fit') {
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

  return { canvas, mismatch: Math.abs(imageAspect / sAspect - 1), imageAspect, screenAspect: sAspect };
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
