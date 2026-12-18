// Compositing, size guard, PNG download and clipboard (SPEC 8).
import { drawShadow, drawCaption } from './stage.js';
import { FORMATS, resolveGradient } from './views.js';
import { capArea } from './screen.js';

let ctxRef = null; // { stage, getState, toast, showSaveModal }

export const EXPORT_FAILED = 'Export failed. Try a smaller size.';
const COPY_UNAVAILABLE = 'Copy is not available here. Use Download instead.';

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

export function guardSize(w, h) {
  const k = Math.min(1, exportLimit() / Math.max(w, h));
  const g = capArea(Math.max(1, Math.floor(w * k)), Math.max(1, Math.floor(h * k)));
  return { ...g, reduced: g.w !== w || g.h !== h };
}

function fillBackground(ctx, w, h, bg) {
  if (!bg || bg.type === 'transparent') return;
  if (bg.type === 'solid') {
    ctx.fillStyle = bg.color;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const g = resolveGradient(bg);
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
  const shadow = stage.shadow;
  const dropShadow = shadow.on && shadow.kind === 'drop' && shadow.layers && shadow.intensity > 0;
  const canvas = document.createElement('canvas');
  canvas.width = g.w; canvas.height = g.h;
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas-2d-unavailable');
    fillBackground(ctx, g.w, g.h, getState().background);
    stage.renderExport(g.w, g.h, {
      onShadowSource: dropShadow ? (src, sw, sh) => drawDropShadow(ctx, src, sw, sh, shadow) : null,
      onTile: (src, x, y, cw, ch) => ctx.drawImage(src, 0, 0, cw, ch, x, y, cw, ch)
    });
    if (contextLost(stage)) throw new Error('context-lost');
    const p = stage.targetParams();
    drawCaption(ctx, stage.captionLines(p.frameAspect, p.padding), stage.caption.color, 0, 0, g.w, g.h, p.padding);
  } catch (e) {
    canvas.width = canvas.height = 0;
    throw e;
  }
  return canvas;
}

function drawDropShadow(ctx, src, sw, sh, shadow) {
  const tmp = document.createElement('canvas');
  tmp.width = sw; tmp.height = sh;
  drawShadow(tmp.getContext('2d'), src, shadow.layers, shadow.intensity, Math.min(sw, sh));
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
  tmp.width = tmp.height = 0;
}

function canvasToBlob(canvas) {
  return new Promise((res, rej) => canvas.toBlob((b) => {
    // Release the large backing store as soon as the PNG exists.
    canvas.width = canvas.height = 0;
    if (b) res(b); else rej(new Error('toBlob failed'));
  }, 'image/png'));
}

function pngChunk(type, data) {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) bytes[4 + i] = type.charCodeAt(i);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
}

async function rgbPNG(canvas) {
  const W = canvas.width, H = canvas.height;
  const rgba = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const rows = new Uint8Array(H * (1 + W * 3));
  let o = 0;
  for (let y = 0; y < H; y++) {
    rows[o++] = 0;
    for (let i = y * W * 4, end = i + W * 4; i < end; i += 4) {
      rows[o++] = rgba[i]; rows[o++] = rgba[i + 1]; rows[o++] = rgba[i + 2];
    }
  }
  const deflated = new Uint8Array(await new Response(new Blob([rows]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, W);
  view.setUint32(4, H);
  header[8] = 8;
  header[9] = 2;
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  return new Blob([signature, pngChunk('IHDR', header), pngChunk('IDAT', deflated), pngChunk('IEND', new Uint8Array(0))], { type: 'image/png' });
}

async function exportBlob(canvas) {
  const format = FORMATS.find((f) => f.id === ctxRef.getState().format);
  if (!format || !format.opaque || typeof CompressionStream !== 'function') return canvasToBlob(canvas);
  try {
    const blob = await rgbPNG(canvas);
    canvas.width = canvas.height = 0;
    return blob;
  } catch (e) {
    return canvasToBlob(canvas);
  }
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

/** "01-home.png": numbered so the set sorts in order, then the screenshot's own name. */
export function setFileName(i, n, name) {
  const base = String(name).replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').trim().slice(0, 80) || 'screenshot';
  return `${String(i + 1).padStart(Math.max(2, String(n).length), '0')}-${base}.png`;
}

export async function renderPNG(w, h) {
  return exportBlob(await renderComposite(w, h, { silent: true }));
}

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256).map((_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1;
      return n;
    });
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

/** Store-only ZIP (PNG is already compressed). files: [{ name, blob }] */
async function zipBlob(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0, centralSize = 0;
  for (const { name, blob } of files) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    // Fields shared by the local and central headers: version, UTF-8 flag, method 0, time, date, crc, sizes, name length
    const common = (v, o) => {
      v.setUint16(o, 20, true); v.setUint16(o + 2, 0x0800, true); v.setUint16(o + 4, 0, true);
      v.setUint16(o + 6, time, true); v.setUint16(o + 8, date, true); v.setUint32(o + 10, crc, true);
      v.setUint32(o + 14, blob.size, true); v.setUint32(o + 18, blob.size, true); v.setUint16(o + 22, nameBytes.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034B50, true);
    common(local, 4);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014B50, true);
    entry.setUint16(4, 20, true);
    common(entry, 6);
    entry.setUint32(42, offset, true);
    parts.push(local.buffer, nameBytes, blob);
    central.push(entry.buffer, nameBytes);
    offset += 30 + nameBytes.length + blob.size;
    centralSize += 46 + nameBytes.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

/** Save rendered shots as one ZIP. reduced: { w, h } when the size was cut to fit this device. */
export async function downloadSet(files, reduced = null) {
  const st = ctxRef.getState();
  const name = `mockups-${st.deviceId}-${st.viewId}-${files.length}.zip`;
  return saveBlob(await zipBlob(files), name, { count: files.length },
    reduced ? ` Size reduced to ${reduced.w} × ${reduced.h} px to fit this device.` : '');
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
  return saveBlob(await exportBlob(canvas), name, { w: W, h: H });
}

/** info: what the save modal shows, { w, h } for an image or { count } for a ZIP. */
async function saveBlob(blob, name, info, note = '') {
  await dlReady;
  if (dlRef) {
    try {
      await dlRef.save({ filename: name, data: blob });
      ctxRef.toast(`Saved ${name}.${note}`);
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
    ctxRef.showSaveModal({ url, blob, name, ...info });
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
    if (ctxRef.showSaveModal) { ctxRef.showSaveModal({ url, blob, name, ...info }); return name; }
    URL.revokeObjectURL(url);
    throw e;
  }
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  ctxRef.toast(`Saved ${name}.${note}`);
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
