// Compositing, size guard, PNG download and clipboard (SPEC 8).
import { drawShadow } from './stage.js';
import { GRADIENTS } from './views.js';

let ctxRef = null; // { stage, getState, toast, showSaveModal }

export const EXPORT_FAILED = 'Export failed. Try a smaller size.';
const COPY_UNAVAILABLE = 'Copy is not available here. Use Download instead.';
// 2D canvas area limit on iOS and iPadOS Safari (4096 x 4096).
const TOUCH_AREA_CAP = 16777216;

export function initExport(ref) {
  ctxRef = ref;
}

export function exportLimit() {
  const { stage } = ctxRef;
  const lim = stage.limits();
  let limit = Math.min(lim.maxTextureSize, lim.maxRenderbufferSize, 8192);
  const smallTouch = navigator.maxTouchPoints > 0 && Math.min(screen.width, screen.height) < 820;
  if (smallTouch || (navigator.deviceMemory && navigator.deviceMemory <= 4)) limit = Math.min(limit, 4096);
  return limit;
}

/** Longest-edge limit everywhere, plus an area cap on touch devices (iPadOS canvas budget). */
export function guardSize(w, h) {
  const limit = exportLimit();
  let k = Math.min(1, limit / Math.max(w, h));
  if (navigator.maxTouchPoints > 0) {
    const area = w * h * k * k;
    if (area > TOUCH_AREA_CAP) k *= Math.sqrt(TOUCH_AREA_CAP / area);
  }
  if (k >= 1) return { w, h, reduced: false };
  let gw = Math.max(1, Math.floor(w * k)), gh = Math.max(1, Math.floor(h * k));
  // Flooring can leave the area a pixel row over the cap; trim the long side if so.
  if (navigator.maxTouchPoints > 0) {
    while (gw * gh > TOUCH_AREA_CAP) { if (gw >= gh) gw--; else gh--; }
  }
  return { w: gw, h: gh, reduced: true };
}

function fillBackground(ctx, w, h, bg) {
  if (!bg || bg.type === 'transparent') return;
  if (bg.type === 'solid') {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const g = GRADIENTS.find((x) => x.id === bg.gradientId) || GRADIENTS[0];
  const th = (g.angle * Math.PI) / 180;
  const L = Math.abs(w * Math.sin(th)) + Math.abs(h * Math.cos(th));
  const cx = w / 2, cy = h / 2;
  const dx = Math.sin(th) * L / 2, dy = -Math.cos(th) * L / 2;
  const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  grad.addColorStop(0, g.a);
  grad.addColorStop(1, g.b);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function contextLost(stage) {
  if (stage.lost) return true;
  try { return !!(stage.gl && stage.gl.isContextLost && stage.gl.isContextLost()); } catch (e) { return false; }
}

/**
 * The single source of truth for exported pixels. Rejects (never resolves with a blank canvas)
 * when the GPU context is lost or any step fails.
 */
export async function renderComposite(w, h, { silent = false } = {}) {
  const { stage, getState, toast } = ctxRef;
  if (contextLost(stage)) throw new Error('context-lost');
  const g = guardSize(Math.round(w), Math.round(h));
  if (g.reduced && !silent) toast(`Export size reduced to ${g.w} × ${g.h} px to fit this device.`);
  const st = getState();
  const shadow = stage.shadow;
  // composite(src, gw, gh[, shadowSrc]): src is the full-size device layer. shadowSrc, when given,
  // is a smaller full-frame copy used only to build the drop shadow.
  const out = await stage.renderExport(g.w, g.h, (src, gw, gh, shadowSrc) => {
    const canvas = document.createElement('canvas');
    canvas.width = gw; canvas.height = gh;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas-2d-unavailable');
    fillBackground(ctx, gw, gh, st.background);
    if (shadow.on && shadow.kind === 'drop' && shadow.layers && shadow.intensity > 0) {
      const s = Math.min(1, 1600 / Math.max(gw, gh));
      const tmp = document.createElement('canvas');
      tmp.width = Math.max(1, Math.round(gw * s));
      tmp.height = Math.max(1, Math.round(gh * s));
      const tctx = tmp.getContext('2d');
      drawShadow(tctx, shadowSrc || src, shadow.layers, shadow.intensity, Math.min(gw, gh) * s);
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(tmp, 0, 0, gw, gh);
      ctx.restore();
      tmp.width = tmp.height = 0;
    }
    ctx.drawImage(src, 0, 0, gw, gh);
    return canvas;
  });
  if (contextLost(stage)) throw new Error('context-lost');
  if (!out || !out.width || !out.height) throw new Error('export-empty');
  return out;
}

function canvasToBlob(canvas) {
  return new Promise((res, rej) => canvas.toBlob((b) => {
    // Release the large backing store as soon as the PNG exists.
    canvas.width = canvas.height = 0;
    if (b) res(b); else rej(new Error('toBlob failed'));
  }, 'image/png'));
}

export function exportFileName(w, h) {
  const st = ctxRef.getState();
  return `mockup-${st.deviceId}-${st.viewId}-${w}x${h}.png`;
}

// Hosted-artifact downloads capability (claude.ai). Resolves to null outside claude.ai or when unavailable.
let dlRef = null;
const dlReady = (async () => {
  try { if (window.claude && typeof window.claude.use === 'function') dlRef = await window.claude.use('downloads'); }
  catch (e) { dlRef = null; }
  return dlRef;
})();
export function downloadsCapability() { return dlReady; }

function isEmbedded() {
  try { return window.self !== window.top; } catch (e) { return true; }
}

/**
 * Renders and saves a PNG. Throws on render failure so the caller can show EXPORT_FAILED.
 * Order: hosted downloads capability, then a normal <a download> at top level, then
 * (in any embedded frame) the save modal, which offers a real download link and Copy.
 */
export async function downloadPNG(w, h) {
  const canvas = await renderComposite(w, h);
  const W = canvas.width, H = canvas.height;
  const name = exportFileName(W, H);
  const blob = await canvasToBlob(canvas);
  await dlReady;
  if (dlRef) {
    try {
      await dlRef.save({ filename: name, data: blob });
      ctxRef.toast(`Saved ${name}.`);
      return name;
    } catch (e) {
      const code = e && e.code;
      if (code === 'declined') { ctxRef.toast('Download cancelled.'); return null; }
      if (code === 'rate_limited') { ctxRef.toast('A save is already waiting for confirmation.'); return null; }
      // anything else: fall through to the browser path / save modal
    }
  }
  const url = URL.createObjectURL(blob);
  if (isEmbedded() && ctxRef.showSaveModal) {
    // A programmatic click inside a sandboxed frame is often refused silently, and after a long
    // render the click's user activation may have expired. The modal's own link gets a fresh click.
    ctxRef.showSaveModal({ url, blob, name, w: W, h: H });
    return name;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } catch (e) {
    a.remove();
    if (ctxRef.showSaveModal) { ctxRef.showSaveModal({ url, blob, name, w: W, h: H }); return name; }
    URL.revokeObjectURL(url);
    throw e;
  }
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  ctxRef.toast(`Saved ${name}.`);
  return name;
}

function clipboardAvailable() {
  return !!(navigator.clipboard && navigator.clipboard.write && typeof window.ClipboardItem !== 'undefined');
}

/**
 * Must be called synchronously inside the click handler: clipboard.write() is invoked before the
 * first await, with the render as a promise (Safari requires the promise form).
 */
export function copyPNG(w, h) {
  const { toast } = ctxRef;
  if (!clipboardAvailable()) {
    toast(COPY_UNAVAILABLE);
    return Promise.resolve(false);
  }
  let renderError = null;
  // Start the render only after clipboard.write() has been called below (a long render must not
  // use up the click's user activation first), and give the busy state a chance to paint.
  const blobPromise = new Promise((r) => setTimeout(r, 30))
    .then(() => renderComposite(w, h))
    .then(canvasToBlob)
    .catch((e) => { renderError = e || new Error('render failed'); throw renderError; });
  let p;
  try {
    p = navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
  } catch (e) {
    blobPromise.catch(() => {});
    toast(COPY_UNAVAILABLE);
    return Promise.resolve(false);
  }
  return p.then(
    () => { toast('Copied to clipboard.'); return true; },
    async (e) => {
      // The clipboard may reject before the render settles; wait for it to tell the two apart.
      await blobPromise.catch(() => {});
      if (renderError) { console.error(renderError); toast(EXPORT_FAILED); }
      else toast(COPY_UNAVAILABLE);
      return false;
    }
  );
}

/** Copy an already rendered PNG blob. Call from a fresh click (the save modal's Copy button). */
export function copyBlob(blob) {
  const { toast } = ctxRef;
  if (!clipboardAvailable()) {
    toast('Copy is not available here. Right-click the image and choose Copy image.');
    return Promise.resolve(false);
  }
  let p;
  try {
    p = navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  } catch (e) {
    toast('Copy is not available here. Right-click the image and choose Copy image.');
    return Promise.resolve(false);
  }
  return p.then(
    () => { toast('Copied to clipboard.'); return true; },
    () => { toast('Copy is not available here. Right-click the image and choose Copy image.'); return false; }
  );
}

export async function renderToDataURL(w, h) {
  const canvas = await renderComposite(w, h, { silent: true });
  const url = canvas.toDataURL('image/png');
  canvas.width = canvas.height = 0;
  return url;
}
