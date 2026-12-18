// Bootstrap, state store, UI wiring and test hooks.
import { Stage, CAPTION, captionLines, captionSpaceFor } from './stage.js';
import {
  VIEW_ORDER, VIEW_LABELS, PRESET_IDS, SHADOWS, FORMATS, STORE_SIZES, GRADIENTS, SOLID_PRESETS, AUTO_LONG_EDGE, ORBIT_LIMITS, PANORAMA, panoramaSlots, panoramaTouches, panoramaGradientAt, viewParams, resolveGradient
} from './views.js';
import { composeScreenCanvas, findStatusBar, makeScreenTexture, decodeImage, thumbnail, logicalSize, screenAspect, notchStrip, touchOnly, ACCEPTED_TYPES } from './screen.js';
import { makeDemoCanvas, demoKindFor } from './demo.js';
import * as exporter from './export.js';

// ---------------------------------------------------------------------------
// Devices module.
// ---------------------------------------------------------------------------

/** Show the stage error state and stop booting. Never resolves. */
function bootFailed(err, kind) {
  if (typeof window.__frameBootError === 'function') window.__frameBootError(err, kind);
  else console.error('Frame could not start:', err);
  window.__mockup = { ready: Promise.resolve(false), error: String((err && err.message) || err) };
  return new Promise(() => {});
}

let devicesModule;
try {
  devicesModule = await import('./devices.js');
  if (!devicesModule.DEVICES || typeof devicesModule.buildDevice !== 'function') throw new Error('devices.js has no DEVICES or buildDevice export.');
} catch (e) {
  await bootFailed(e, 'models');
}
const { DEVICES, buildDevice, CLAY_COLORS, DEFAULT_CLAY } = devicesModule;
const STYLES = ['real', 'clay'];
const DEVICE_ORDER = (devicesModule.DEVICE_ORDER || ['iphone', 'ipad', 'macbook', 'android', 'android-tablet', 'browser']).filter((id) => DEVICES[id]);

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const el = {
  stage: $('stage'), gl: $('gl'), shadow: $('shadow'), under: $('under'), over: $('over'), frameBg: $('frameBg'), outline: $('frameOutline'),
  badge: $('sizeBadge'), hint: $('orbitHint'), loading: $('loading'),
  dropzone: $('dropzone'), fileInput: $('fileInput'), fileCard: $('fileCard'), fileThumb: $('fileThumb'),
  fileName: $('fileName'), fileSize: $('fileSize'), replaceBtn: $('replaceBtn'), removeBtn: $('removeBtn'),
  shots: $('shots'), addBtn: $('addBtn'), clearBtn: $('clearBtn'), downloadAllBtn: $('downloadAllBtn'), settings: $('settings'), saveTitle: $('saveTitle'),
  aspectNotice: $('aspectNotice'), aspectText: $('aspectText'), switchBtn: $('switchBtn'),
  devices: $('devices'), swatches: $('swatches'), colourName: $('colourName'), styleSeg: $('styleSeg'), clayColor: $('clayColor'),
  secAddress: $('secAddress'), urlInput: $('urlInput'),
  views: $('views'), resetView: $('resetView'), orient: $('orient'),
  fitSeg: $('fitSeg'), glare: $('glare'), cleanRow: $('cleanRow'), cleanBar: $('cleanBar'),
  bgSeg: $('bgSeg'), bgNote: $('bgNote'), solidRow: $('solidRow'), bgColor: $('bgColor'), solidSwatches: $('solidSwatches'),
  gradientRow: $('gradientRow'), gradFrom: $('gradFrom'), gradTo: $('gradTo'), gradients: $('gradients'),
  shadowOn: $('shadowOn'), shadowStrength: $('shadowStrength'), shadowOut: $('shadowOut'),
  format: $('format'), panoramaRow: $('panoramaRow'), panorama: $('panorama'), panoramaNote: $('panoramaNote'), padding: $('padding'), paddingOut: $('paddingOut'), caption: $('caption'), captionLayer: $('captionLayer'), captionToneRow: $('captionToneRow'), captionTone: $('captionTone'),
  scaleSeg: $('scaleSeg'), sizeLine: $('sizeLine'), downloadBtn: $('downloadBtn'), copyBtn: $('copyBtn'),
  dropOverlay: $('dropOverlay'), toast: $('toast'), progress: $('progress'),
  saveModal: $('saveModal'), saveImg: $('saveImg'), saveClose: $('saveClose'), saveLink: $('saveLink'),
  saveCopy: $('saveCopy'), saveMeta: $('saveMeta'), saveHint: $('saveHint'), saveText: $('saveText'), shareBtn: $('shareBtn'),
  pasteKey: $('pasteKey'), pasteHint: $('pasteHint'), stageError: $('stageError')
};

const isMac = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent);
el.pasteKey.textContent = isMac ? 'Cmd+V' : 'Ctrl+V';
// Touch-only devices: no keyboard paste and no right-click.
if (touchOnly) {
  el.pasteHint.hidden = true;
  el.saveHint.textContent = 'If the download does not start, press and hold the image to save it.';
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
let toastTimer = 0;
let toastAction = null; // { label, run } while a toast with a button is showing
const TOAST_FADE_MS = 160;
function hideToast() {
  clearTimeout(toastTimer);
  toastAction = null;
  el.toast.classList.remove('show', 'has-action');
  const b = el.toast.querySelector('button');
  if (!b) return;
  if (document.activeElement === b) focusScreenshot();
  setTimeout(() => b.remove(), TOAST_FADE_MS);
}
function armToast() {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, toastAction ? 8000 : 2600);
}
function runToastAction() {
  const a = toastAction;
  hideToast();
  if (a) a.run();
}
/** action: optional { label, run }. Gives the toast a button and a longer life; Cmd/Ctrl+Z also runs it. */
function toast(msg, action = null) {
  if (el.toast.contains(document.activeElement)) focusScreenshot();
  el.toast.textContent = msg;
  toastAction = action;
  el.toast.classList.toggle('has-action', !!action);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', runToastAction);
    el.toast.appendChild(b);
  }
  el.toast.classList.add('show');
  armToast();
}
// Do not time out under the pointer or while the button has focus.
for (const t of ['pointerenter', 'focusin']) el.toast.addEventListener(t, () => clearTimeout(toastTimer));
for (const t of ['pointerleave', 'focusout']) el.toast.addEventListener(t, () => { if (toastAction) armToast(); });

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const STORAGE_KEY = 'frame.v1';
const CAPTION_TONES = ['auto', 'dark', 'light'];
const STORE_SET = 'store-set';
const defaults = () => ({
  deviceId: 'iphone', colorId: DEVICES.iphone.defaultColor, style: 'real', clayColor: DEFAULT_CLAY, viewId: 'tilt-left', orientation: 'portrait',
  fit: 'fill', glare: false, cleanBar: false,
  background: { type: 'transparent', color: '#F4F3F0', gradientId: 'mist', from: GRADIENTS[0].a, to: GRADIENTS[0].b },
  shadow: { on: true, intensity: 1 }, format: 'auto', panorama: false, scale: 2, padding: 0.10, urlText: 'yourproduct.com',
  caption: '', captionTone: 'auto', image: null
});

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function validPatch(p, deviceId) {
  const out = {};
  if (!isObject(p)) return out;
  if (DEVICE_ORDER.includes(p.deviceId)) out.deviceId = p.deviceId;
  const m = DEVICES[out.deviceId || deviceId];
  if (m.colors.some((c) => c.id === p.colorId)) out.colorId = p.colorId;
  else if (out.deviceId) out.colorId = m.defaultColor;
  if (STYLES.includes(p.style)) out.style = p.style;
  if (isHex(p.clayColor)) out.clayColor = p.clayColor.toUpperCase();
  if (PRESET_IDS.includes(p.viewId)) out.viewId = p.viewId;
  else if (p.viewId === 'free' && PRESET_IDS.includes(p.lastPreset)) {
    out.viewId = p.lastPreset;
    if (isObject(p.orbit) && Number.isFinite(p.orbit.az) && Number.isFinite(p.orbit.el)) out.orbit = { az: p.orbit.az, el: p.orbit.el };
  }
  if (p.orientation === 'portrait' || p.orientation === 'landscape') out.orientation = p.orientation;
  if (p.fit === 'fill' || p.fit === 'fit') out.fit = p.fit;
  if (typeof p.glare === 'boolean') out.glare = p.glare;
  if (typeof p.cleanBar === 'boolean') out.cleanBar = p.cleanBar;
  if (isObject(p.background)) {
    const bg = p.background, b = {};
    if (['transparent', 'solid', 'gradient'].includes(bg.type)) b.type = bg.type;
    for (const key of ['color', 'from', 'to']) if (isHex(bg[key])) b[key] = bg[key].toUpperCase();
    if (bg.gradientId === 'custom' || GRADIENTS.some((g) => g.id === bg.gradientId)) b.gradientId = bg.gradientId;
    if (Object.keys(b).length) out.background = b;
  }
  if (isObject(p.shadow)) {
    const sh = {};
    if (typeof p.shadow.on === 'boolean') sh.on = p.shadow.on;
    if (Number.isFinite(p.shadow.intensity)) sh.intensity = clamp(p.shadow.intensity, 0, 1.5);
    if (Object.keys(sh).length) out.shadow = sh;
  }
  if (FORMATS.some((f) => f.id === p.format)) out.format = p.format;
  if (typeof p.panorama === 'boolean') out.panorama = p.panorama;
  if ([1, 2, 4].includes(p.scale)) out.scale = p.scale;
  if (Number.isFinite(p.padding)) out.padding = clamp(p.padding, 0.04, 0.25);
  if (typeof p.urlText === 'string') out.urlText = p.urlText.slice(0, 40);
  if (typeof p.caption === 'string') out.caption = p.caption.slice(0, CAPTION.maxLength);
  if (CAPTION_TONES.includes(p.captionTone)) out.captionTone = p.captionTone;
  return out;
}

function loadPersisted() {
  const s = defaults();
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) { stored = null; }
  const { orbit, background, shadow, ...patch } = validPatch(stored, s.deviceId);
  Object.assign(s, patch, { background: { ...s.background, ...background }, shadow: { ...s.shadow, ...shadow } });
  normalise(s);
  return s;
}

function isHex(v) {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
}

function formatOf(id) {
  return FORMATS.find((f) => f.id === id) || FORMATS[0];
}

function normalise(s) {
  if (s.format === STORE_SET && !STORE_SIZES[s.deviceId]) s.format = 'auto';
  if (formatOf(s.format).opaque && s.background.type === 'transparent') s.background.type = 'solid';
}

let persistTimer = 0;
function persist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      const { image, ...rest } = state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    } catch (e) { /* ignore */ }
  }, 200);
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

const state = loadPersisted();
state.lastPreset = state.viewId;
let mismatch = 0, imageAspect = 0;

const meta = () => DEVICES[state.deviceId];
const effOrientation = () => (meta().supportsLandscape ? state.orientation : 'portrait');

// ---------------------------------------------------------------------------
// Stage and device
// ---------------------------------------------------------------------------
let glLost = false;
let stage;
try {
  stage = new Stage({
    stageEl: el.stage, glCanvas: el.gl, shadowCanvas: el.shadow, captionCanvas: el.captionLayer, underCanvas: el.under, overCanvas: el.over, bgEl: el.frameBg, outlineEl: el.outline,
    onFree: () => {
      if (state.viewId !== 'free') { state.viewId = 'free'; syncViewUI(); persist(); }
      el.hint.classList.add('gone');
      dropNeighbours();
    },
    onOrbitEnd: () => retarget({ animate: true, keepOrbit: true }),
    onContextLost: () => {
      glLost = true;
      syncExportButtons();
      toast('Graphics context lost. Reloading the preview.');
    }
  });
} catch (e) {
  let webgl = false;
  try { webgl = !!document.createElement('canvas').getContext('webgl2'); } catch (err) { webgl = false; }
  await bootFailed(e, webgl ? 'preview' : 'webgl');
}
el.gl.addEventListener('webglcontextrestored', () => { glLost = false; syncExportButtons(); });

// Save modal: fallback when neither the hosted downloads capability nor a direct download is available.
let saveBlob = null;
let saveReturnFocus = null;
/** count: set when the file is a ZIP of that many images, which has no preview and cannot be copied. */
function openSaveModal(focus) {
  saveReturnFocus = document.activeElement === document.body ? exportFocus : document.activeElement;
  el.saveModal.hidden = false;
  focus.focus();
}
function showSaveModal({ url, blob, name, w, h, count = 0 }) {
  saveBlob = blob;
  el.saveImg.hidden = el.saveCopy.hidden = el.saveHint.hidden = !!count;
  el.saveLink.hidden = false;
  el.saveText.hidden = true;
  el.saveTitle.textContent = count ? 'Your images are ready' : 'Your image is ready';
  el.saveLink.textContent = count ? 'Download ZIP' : 'Download PNG';
  if (!count) el.saveImg.src = url;
  el.saveLink.href = url;
  el.saveLink.download = name;
  el.saveMeta.textContent = count ? `${name} · ${count} images` : `${name} · ${w} × ${h} px`;
  openSaveModal(el.saveLink);
}
function showLookModal(text, embedded) {
  saveBlob = null;
  el.saveImg.hidden = el.saveLink.hidden = el.saveCopy.hidden = el.saveHint.hidden = true;
  el.saveText.hidden = false;
  el.saveTitle.textContent = embedded ? 'Code for this look' : 'Link to this look';
  el.saveMeta.textContent = embedded ? 'Copy the code and paste it into Frame to apply the look.' : 'Copy the link. It carries the look, not your screenshot.';
  el.saveText.value = text;
  openSaveModal(el.saveText);
  el.saveText.select();
}
function closeSaveModal() {
  if (el.saveModal.hidden) return;
  el.saveModal.hidden = true;
  const u = el.saveLink.getAttribute('href') || '';
  el.saveImg.removeAttribute('src');
  el.saveLink.setAttribute('href', '#');
  saveBlob = null;
  if (u.startsWith('blob:')) URL.revokeObjectURL(u);
  // The button that opened the modal may still be disabled while busy; land on Download either way.
  const back = saveReturnFocus && !saveReturnFocus.disabled ? saveReturnFocus : el.downloadBtn;
  setTimeout(() => back.focus(), 0);
}
exporter.initExport({ stage, toast, getState: () => state, showSaveModal });
el.saveClose.addEventListener('click', closeSaveModal);
el.saveModal.addEventListener('click', (e) => { if (e.target === el.saveModal) closeSaveModal(); });
// Fresh click: clipboard.write runs synchronously in this handler.
el.saveCopy.addEventListener('click', () => { if (saveBlob) exporter.copyBlob(saveBlob); });
el.saveModal.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const f = [el.saveClose, el.saveText, el.saveLink, el.saveCopy].filter((x) => !x.hidden);
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
});

let device = null;
let screenTex = null;
let shownTex = null;
// One demo canvas at a time (current device kind and size); released when a screenshot is loaded.
let demoEntry = null; // { key, canvas }

function releaseDemo() {
  if (!demoEntry) return;
  demoEntry.canvas.width = demoEntry.canvas.height = 0;
  demoEntry = null;
}

function buildCurrentDevice() {
  const inst = buildDevice(state.deviceId, { colorId: state.colorId, style: state.style, clayColor: state.clayColor, urlText: state.urlText });
  stage.setDevice(inst, meta());
  device = inst;
  if (device.setUrlText) device.setUrlText(state.urlText);
  device.setGlare(!!state.glare);
  recomposeScreen();
}

function demoSource(m, orientation) {
  const { lw, lh } = logicalSize(m, orientation);
  const kind = demoKindFor(m);
  const key = `${kind}:${lw}x${lh}`;
  if (!demoEntry || demoEntry.key !== key) {
    releaseDemo();
    demoEntry = { key, canvas: makeDemoCanvas(kind, lw, lh) };
  }
  return demoEntry.canvas;
}

/** The status bar can be cleaned: a portrait phone showing a full screenshot whose bar was found. */
function canCleanBar(shot = state.image) {
  return !!(shot && shot.statusBar) && meta().kind === 'phone' && effOrientation() === 'portrait'
    && Math.abs(shot.width / shot.height / screenAspect(meta(), 'portrait') - 1) <= 0.03;
}

function screenCanvasFor(shot, source) {
  return composeScreenCanvas({
    source, device: meta(), orientation: effOrientation(), fit: state.fit, maxTextureSize: stage.renderer.capabilities.maxTextureSize,
    statusBar: state.cleanBar && canCleanBar(shot) ? shot.statusBar : null
  });
}

async function withShotScreen(shot, fn) {
  if (shot === state.image) return fn();
  const bitmap = await decodeImage(shot.blob);
  const shown = device;
  const outer = shownTex === screenTex ? null : shownTex;
  let tex = null;
  try {
    tex = makeScreenTexture(screenCanvasFor(shot, bitmap).canvas, stage.renderer);
    shown.setScreenTexture(tex);
    shownTex = tex;
    return await fn();
  } finally {
    if (bitmap.close) bitmap.close();
    if (tex) {
      if (shown === device) {
        shownTex = outer || screenTex;
        shown.setScreenTexture(shownTex);
        stage.invalidate();
      }
      const canvas = tex.image;
      tex.dispose();
      canvas.width = canvas.height = 0;
    }
  }
}

function recomposeScreen() {
  if (!device) return;
  const m = meta();
  const orientation = effOrientation();
  if (state.image) releaseDemo();
  const source = state.image ? state.image.bitmap : demoSource(m, orientation);
  const res = screenCanvasFor(state.image, source);
  const tex = makeScreenTexture(res.canvas, stage.renderer);
  device.setScreenTexture(tex);
  shownTex = tex;
  if (screenTex) {
    const old = screenTex.image;
    screenTex.dispose();
    if (old && old !== res.canvas && 'width' in old) old.width = old.height = 0;
  }
  screenTex = tex;
  mismatch = state.image ? res.mismatch : 0;
  imageAspect = res.imageAspect;
  stage.invalidate();
  syncNotice();
}

function naturalOrientation(m, shot) {
  const ia = shot.width / shot.height;
  const dp = Math.abs(Math.log(ia / screenAspect(m, 'portrait')));
  const dl = Math.abs(Math.log(ia / screenAspect(m, 'landscape')));
  if (Math.abs(dp - dl) < 1e-3) return null;
  return dl < dp ? 'landscape' : 'portrait';
}

function autoOrientation(m) {
  if (!m.supportsLandscape) return state.orientation;
  if (!state.image) return m.defaultOrientation;
  return naturalOrientation(m, state.image) || state.orientation;
}

// ---------------------------------------------------------------------------
// View targeting
// ---------------------------------------------------------------------------
function currentPreset() {
  return state.viewId === 'free' ? state.lastPreset : state.viewId;
}

function shadowSpecFor(presetId) {
  const m = meta();
  const v = viewParams(m.viewSet, presetId) || viewParams(m.viewSet, 'front');
  if (m.shadow === 'ground') return { kind: 'ground', layers: null, ground: v.ground || 1 };
  return { kind: 'drop', layers: SHADOWS[v.shadow] || SHADOWS.soft, ground: 1 };
}

function presetParams() {
  const m = meta();
  return viewParams(m.viewSet, currentPreset()) || viewParams(m.viewSet, 'front');
}

function computeTarget({ keepOrbit = false } = {}) {
  const preset = presetParams();
  const cur = stage.targetParams();
  let base;
  if (state.viewId === 'free') {
    base = { az: cur.az, el: cur.el, roll: cur.roll, rx: cur.rx, fov: cur.fov };
    if (keepOrbit) { base.az = stage.params.az; base.el = stage.params.el; }
  } else {
    base = { az: preset.az, el: preset.el, roll: preset.roll, rx: preset.rx, fov: preset.fov };
  }
  const t = {
    ...base,
    orientAngle: effOrientation() === 'landscape' ? 90 : 0,
    padding: Math.max(state.padding, preset.pad)
  };
  return frameTarget(t);
}

function frameTarget(t) {
  const fmt = formatOf(state.format);
  const size = canvasSize(fmt);
  t.frameAspect = fmt.id === 'auto' ? stage.computeAutoAspect(t) : size.w / size.h;
  t.captionSpace = panoramaActive()
    ? Math.max(...shots.map((s) => captionSpaceFor(captionLines(s.caption, t.frameAspect, t.padding))))
    : stage.captionSpace(t.frameAspect, t.padding);
  return t;
}

const panoramaFits = () => !!formatOf(state.format).opaque && meta().kind === 'phone';
const panoramaReady = () => shots.length > 1 && effOrientation() === 'portrait' && shots.every((s) => (s.orientation || naturalOrientation(meta(), s)) !== 'landscape');
const panoramaActive = () => state.panorama && panoramaFits() && panoramaReady();

function syncSlot() {
  const slot = panoramaActive() ? panoramaSlots(shots.length)[shots.indexOf(state.image)] : null;
  stage.setSlot(slot ? slot.x : 0, slot ? slot.y : 0);
  syncNeighbours();
}

const NEIGHBOUR_DELAY_MS = 250;
const sprites = new Map();
let neighbourToken = 0, neighbourTimer = 0;
let renderingSet = false;

function neighbourPlan() {
  if (!panoramaActive()) return [];
  const index = shots.indexOf(state.image);
  const slots = panoramaSlots(shots.length);
  return shots.map((shot, k) => ({ shot, x: k - index + slots[k].x, y: slots[k].y, over: k > index }))
    .filter((n, k) => k !== index && panoramaTouches(slots, k, index));
}

function spriteSize() {
  const fr = stage.frameRect(stage.targetParams().frameAspect);
  const pr = stage.renderer.getPixelRatio();
  return { w: Math.max(1, Math.round(fr.w * pr)), h: Math.max(1, Math.round(fr.h * pr)) };
}

function spriteSignature({ w, h }) {
  const look = LOOK_KEYS.filter((k) => k !== 'background' && k !== 'captionTone').map((k) => state[k]);
  return JSON.stringify([look, stage.targetParams(), w, h]);
}

function showNeighbours(plan, signature) {
  stage.setNeighbours(plan.filter((n) => sprites.has(n.shot) && sprites.get(n.shot).signature === signature)
    .map((n) => ({ ...n, canvas: sprites.get(n.shot).canvas })));
}

function dropNeighbours() {
  neighbourToken++;
  clearTimeout(neighbourTimer);
  stage.setNeighbours([]);
  for (const { canvas } of sprites.values()) canvas.width = canvas.height = 0;
  sprites.clear();
}

function syncNeighbours() {
  const plan = neighbourPlan();
  if (!plan.length) { dropNeighbours(); return; }
  const token = ++neighbourToken;
  clearTimeout(neighbourTimer);
  const size = spriteSize();
  const signature = spriteSignature(size);
  showNeighbours(plan, signature);
  for (const [shot, sprite] of sprites) {
    if (sprite.signature === signature && plan.some((n) => n.shot === shot)) continue;
    sprite.canvas.width = sprite.canvas.height = 0;
    sprites.delete(shot);
  }
  const missing = plan.filter((n) => !sprites.has(n.shot));
  if (!missing.length) return;
  const render = async () => {
    if (token !== neighbourToken) return;
    if (busy || editing || renderingSet || glLost || stage.tween || stage.dragging) { neighbourTimer = setTimeout(render, NEIGHBOUR_DELAY_MS); return; }
    try {
      for (const { shot } of missing) {
        const canvas = await withShotScreen(shot, () => (token === neighbourToken && !renderingSet ? exporter.renderLayer(size.w, size.h) : null));
        if (!canvas) return;
        if (token !== neighbourToken) { canvas.width = canvas.height = 0; return; }
        sprites.set(shot, { signature, canvas });
      }
      showNeighbours(plan, signature);
    } catch (e) {
      console.error('Panorama preview failed:', e);
    }
  };
  neighbourTimer = setTimeout(render, NEIGHBOUR_DELAY_MS);
}

const captionText = () => (state.image ? state.image.caption || '' : state.caption);

const CAPTION_DARK = '#1B1C1E';
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function mixHex(a, b, t) {
  return '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');
}

function captionColour(bg, tone, stripAt = 0.5) {
  if (tone === 'dark') return CAPTION_DARK;
  if (tone === 'light') return '#FFFFFF';
  if (bg.type === 'transparent') return CAPTION_DARK;
  const g = resolveGradient(bg);
  const L = luminance(bg.type === 'solid' ? bg.color : mixHex(g.a, g.b, stripAt));
  return (L + 0.05) / (luminance(CAPTION_DARK) + 0.05) >= 1.05 / (L + 0.05) ? CAPTION_DARK : '#FFFFFF';
}

function frameCaptionColour(index, aspect) {
  return captionColour(state.background, state.captionTone, panoramaActive() ? panoramaGradientAt(shots.length, aspect, index) : 0.5);
}

function syncCaption() {
  const strip = panoramaActive() ? canvasSize(formatOf(state.format)) : null;
  stage.setCaption({ text: captionText(), color: frameCaptionColour(shots.indexOf(state.image), strip ? strip.w / strip.h : 1) });
  el.captionToneRow.hidden = !captionText().trim();
}

function setCaption(text, { animate = true } = {}) {
  const value = String(text).slice(0, CAPTION.maxLength);
  if (state.image) state.image.caption = value; else state.caption = value;
  if (el.caption.value !== value) el.caption.value = value;
  syncCaption();
  const now = stage.targetParams();
  const next = computeTarget();
  if (next.captionSpace !== now.captionSpace || next.frameAspect !== now.frameAspect) retarget({ animate });
  persist();
}

function retarget({ animate = true, keepOrbit = false, tweenKeys } = {}) {
  const spec = shadowSpecFor(currentPreset());
  stage.setShadow({ on: state.shadow.on, intensity: state.shadow.intensity, ...spec });
  const t = computeTarget({ keepOrbit });
  const opts = { animate, free: state.viewId === 'free', keepOrbit: keepOrbit && state.viewId === 'free' };
  if (tweenKeys) opts.tweenKeys = tweenKeys;
  stage.setTarget(t, opts);
  syncSlot();
  syncSize();
}

let storeIndex = 0;
function storeSizes() {
  const swap = effOrientation() === 'landscape';
  return (STORE_SIZES[state.deviceId] || []).map(({ name, w, h }) => {
    const [W, H] = swap ? [h, w] : [w, h];
    return { folder: `${name}-${W}x${H}`, w: W, h: H };
  });
}

function canvasSize(fmt) {
  return fmt.id === STORE_SET ? storeSizes()[storeIndex] : fmt;
}

function outputSize() {
  const fmt = formatOf(state.format);
  if (fmt.fixed) {
    const { w, h } = canvasSize(fmt);
    return { w, h };
  }
  const s = state.scale;
  if (fmt.id === 'auto') {
    const A = stage.targetParams().frameAspect;
    const long = AUTO_LONG_EDGE * s;
    return A >= 1 ? { w: long, h: Math.round(long / A) } : { w: Math.round(long * A), h: long };
  }
  return { w: fmt.w * s, h: fmt.h * s };
}

// ---------------------------------------------------------------------------
// setState
// ---------------------------------------------------------------------------
let deviceSwapToken = 0;

async function setState(patch, { animate = true } = {}) {
  const prev = { ...state, background: { ...state.background }, shadow: { ...state.shadow } };
  if (patch.background) patch = { ...patch, background: { ...state.background, ...patch.background } };
  if (patch.shadow) patch = { ...patch, shadow: { ...state.shadow, ...patch.shadow } };
  Object.assign(state, patch);
  normalise(state);
  syncCaption();

  const deviceChanged = 'deviceId' in patch && patch.deviceId !== prev.deviceId;
  if (deviceChanged) for (const s of shots) delete s.orientation;
  if ((deviceChanged || 'image' in patch) && toastAction) hideToast(); // an older Undo no longer applies
  if (deviceChanged) {
    const m = meta();
    if (!('colorId' in patch)) state.colorId = m.defaultColor;
    if (!('viewId' in patch)) state.viewId = m.defaultView;
    if (!('orientation' in patch)) state.orientation = autoOrientation(m);
  }
  if ('image' in patch && !deviceChanged) {
    if (!('orientation' in patch)) state.orientation = autoOrientation(meta());
  }
  if (state.viewId !== 'free') state.lastPreset = state.viewId;

  if (deviceChanged) {
    const token = ++deviceSwapToken;
    const reduce = !animate || stage.reducedMotion;
    if (!reduce) {
      el.stage.classList.add('dip');
      await new Promise((r) => setTimeout(r, 80));
      if (token !== deviceSwapToken) return;
    }
    buildCurrentDevice();
    retarget({ animate: !reduce, tweenKeys: ['frameAspect'] });
    if (!reduce) requestAnimationFrame(() => el.stage.classList.remove('dip'));
    else el.stage.classList.remove('dip');
  } else {
    const rebuild = state.style !== prev.style;
    if (rebuild) buildCurrentDevice();
    else if (device) {
      if (state.colorId !== prev.colorId) device.setColor(state.colorId);
      if (state.clayColor !== prev.clayColor) device.setClayColor(state.clayColor);
      if (state.glare !== prev.glare) device.setGlare(!!state.glare);
      if (state.urlText !== prev.urlText && device.setUrlText) device.setUrlText(state.urlText);
    }
    const reTex = 'image' in patch || state.fit !== prev.fit || state.cleanBar !== prev.cleanBar || effOrientationOf(prev) !== effOrientation();
    if (reTex && !rebuild) recomposeScreen();
    const needsRetarget = ['viewId', 'orientation', 'padding', 'format', 'panorama', 'image', 'shadow'].some((k) => k in patch) || reTex;
    if (needsRetarget) retarget({ animate });
    else {
      stage.invalidate();
      syncNeighbours();
    }
  }
  syncUI();
  persist();
}

function effOrientationOf(s) {
  const m = DEVICES[s.deviceId];
  return m.supportsLandscape ? s.orientation : 'portrait';
}

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------
// Widths Android phones use. The two phone screens differ by 0.3% in shape, so the width tells them apart.
const ANDROID_WIDTHS = [720, 1008, 1080, 1280, 1344, 1440];
let devicePicked = false; // the current device was chosen by hand and no screenshot has fitted it yet

/** How far apart two aspect ratios are, as a fraction: 0 is identical. */
const aspectGap = (a, b) => Math.max(a / b, b / a) - 1;
function deviceGap(m, w, h) {
  if (notchStrip(m, w, h)) return 0;
  const aspect = w / h;
  const gaps = (m.supportsLandscape ? ['portrait', 'landscape'] : ['portrait']).map((o) => aspectGap(aspect, screenAspect(m, o)));
  return Math.min(...gaps);
}

const SAME_GAP = 0.005;
const CLEARLY_CLOSER = 0.05;
const claimGap = (m) => (m.kind === 'tablet' ? 0.1 : 0.12);

function closestDevice(w, h) {
  let best = null;
  for (const id of DEVICE_ORDER) {
    const m = DEVICES[id];
    const gap = deviceGap(m, w, h);
    if (gap > claimGap(m)) continue;
    const tie = best && Math.abs(gap - best.gap) <= SAME_GAP;
    if (!best || (!tie && gap < best.gap) || (tie && !m.supportsLandscape && DEVICES[best.id].supportsLandscape)) best = { id, gap };
  }
  return best;
}

/** The device a new screenshot clearly belongs on, or null to stay put. */
function betterDevice(w, h) {
  const here = deviceGap(meta(), w, h);
  const best = closestDevice(w, h);
  if (here <= 0.2) {
    const sibling = best && best.id !== state.deviceId && DEVICES[best.id].kind === meta().kind && best.gap <= here - CLEARLY_CLOSER;
    if (!sibling) { devicePicked = false; return null; }
    return devicePicked ? null : best.id;
  }
  if (devicePicked || !best) return null;
  if (DEVICES[best.id].kind === 'phone') {
    const id = ANDROID_WIDTHS.includes(Math.min(w, h)) ? 'android' : 'iphone';
    if (DEVICES[id]) return id;
  }
  return best.id;
}

/** Device, colour, view and orientation as they are now; returns a function that puts them back. */
function snapshotDevice() {
  const { deviceId, colorId, viewId, orientation, lastPreset } = state;
  const { az, el: elev, roll, rx, fov } = stage.targetParams();
  return async () => {
    devicePicked = true;
    await setState({ deviceId, colorId, viewId, orientation });
    if (viewId !== 'free' || state.deviceId !== deviceId) return;
    state.lastPreset = lastPreset;
    stage.setTarget({ ...stage.targetParams(), az, el: elev, roll, rx, fov }, { animate: false, free: true });
    retarget({ animate: false });
    syncUI();
    persist();
  };
}

// The set. state.image is the active shot and the only one holding a decoded bitmap; device, view,
// background and the rest of the state apply to every shot. Not persisted.
// shot = { blob, name, width, height, thumb, statusBar, bitmap, caption, orientation? (chosen by hand) }
const MAX_SHOTS = 40;
const UNSUPPORTED = 'That file type is not supported. Use PNG, JPG or WebP.';
let shots = [];
let activateToken = 0;

function releaseBitmap(shot) {
  if (shot && shot.bitmap && shot !== state.image) {
    if (shot.bitmap.close) shot.bitmap.close();
    shot.bitmap = null;
  }
}

/** Read one file. Returns a shot with its bitmap still open, or null if it is not a usable image. */
async function readShot(blob, name) {
  if (!blob || !ACCEPTED_TYPES.includes(blob.type)) return null;
  try {
    const bitmap = await decodeImage(blob);
    const small = await thumbnail(bitmap).catch(() => null);
    return { blob, name, width: bitmap.width, height: bitmap.height, thumb: URL.createObjectURL(small || blob), statusBar: findStatusBar(bitmap), bitmap, caption: '' };
  } catch (e) {
    return null;
  }
}

/** Show a shot (null for the demo screen). patch: other state to change in the same step. */
async function activate(shot, { animate = true, patch = {} } = {}) {
  const token = ++activateToken;
  if (shot && !shot.bitmap) {
    const bitmap = await decodeImage(shot.blob);
    if (token !== activateToken || shot.bitmap) { if (bitmap.close) bitmap.close(); if (token !== activateToken) return; }
    else shot.bitmap = bitmap;
  }
  const prev = state.image;
  const own = shot && shot.orientation && !patch.deviceId ? { orientation: shot.orientation } : {};
  await setState({ image: shot, ...own, ...patch }, { animate });
  releaseBitmap(prev);
}

function forget(list) {
  for (const s of list) { URL.revokeObjectURL(s.thumb); releaseBitmap(s); }
}

/** Replace everything with one image and leave the device alone (test hooks). */
async function loadBlob(blob, name = 'Screenshot') {
  const shot = await readShot(blob, name);
  if (!shot) { toast(UNSUPPORTED); return false; }
  const old = shots;
  shots = [shot];
  await activate(shot);
  forget(old);
  return true;
}

/**
 * Files from drop, paste or browse. mode 'replace' swaps the active shot, 'add' appends. The first
 * screenshot of a new set may move to the device it fits; later ones join the look already chosen.
 */
let editing = false;
const canEdit = () => !busy && !editing;
const STILL_WORKING = 'Still working on the last step. Try again in a moment.';
async function addFiles(files, mode) {
  if (!files.length) return;
  if (!canEdit()) { toast(STILL_WORKING); return; }
  editing = true;
  try {
    const replaced = mode === 'replace' && state.image ? state.image : null;
    const room = MAX_SHOTS - shots.length + (replaced ? 1 : 0);
    const fresh = [];
    for (const f of files.slice(0, Math.max(0, room))) {
      const shot = await readShot(f, f.shotName || f.name);
      if (!shot) continue;
      if (fresh.length) releaseBitmap(shot);
      fresh.push(shot);
    }
    const tooMany = files.length > room;
    const skipped = Math.min(files.length, room) - fresh.length;
    if (!fresh.length) {
      toast(tooMany ? `A set can hold ${MAX_SHOTS} screenshots.` : files.length > 1 ? 'Those file types are not supported. Use PNG, JPG or WebP.' : UNSUPPORTED);
      return;
    }
    if (replaced) fresh[0].caption = replaced.caption;
    else if (!shots.length) fresh[0].caption = state.caption;
    const at = replaced ? shots.indexOf(replaced) : -1;
    const next = shots.slice();
    if (at >= 0) next.splice(at, 1, ...fresh);
    else next.push(...fresh);
    const newSet = next.length === fresh.length;
    shots = next;

    const first = fresh[0];
    const moveTo = newSet ? betterDevice(first.width, first.height) : null;
    const undo = moveTo ? snapshotDevice() : null;
    await activate(first, { patch: moveTo ? { deviceId: moveTo } : {} });
    if (replaced) forget([replaced]);

    const notes = [];
    if (moveTo && state.deviceId === moveTo) notes.push(`Moved to ${DEVICES[moveTo].label} to fit your screenshot${fresh.length > 1 ? 's' : ''}.`);
    else if (fresh.length > 1) notes.push(`Added ${fresh.length} screenshots.`);
    if (tooMany) notes.push(`A set can hold ${MAX_SHOTS}.`);
    if (skipped > 0) notes.push(skipped === 1 ? 'One file was skipped.' : `${skipped} files were skipped.`);
    if (notes.length) toast(notes.join(' '), undo && state.deviceId === moveTo ? { label: 'Undo', run: undo } : null);
  } finally {
    editing = false;
  }
}

/** Dropped or pasted: a single image swaps a single image, anything else builds the set. */
const incomingMode = (n) => (shots.length === 1 && n === 1 ? 'replace' : 'add');

async function removeActive() {
  const shot = state.image;
  if (!shot || !canEdit()) return;
  editing = true;
  try {
    const i = shots.indexOf(shot);
    if (i < 0) return;
    shots = shots.filter((s) => s !== shot);
    await activate(shots[Math.min(i, shots.length - 1)] || null);
    forget([shot]);
    focusScreenshot();
  } finally {
    editing = false;
  }
}

async function clearImage(animate = true) {
  const old = shots;
  shots = [];
  await activate(null, { animate });
  forget(old);
}

function focusScreenshot() {
  const active = Array.from(el.shots.children).find((b) => b.shot === state.image);
  (active || (state.image ? el.replaceBtn : el.dropzone)).focus();
}

let pickMode = 'add';
function browse(mode) {
  pickMode = mode;
  el.fileInput.click();
}

el.dropzone.addEventListener('click', () => browse('add'));
el.dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); browse('add'); }
});
el.replaceBtn.addEventListener('click', () => browse('replace'));
el.addBtn.addEventListener('click', () => browse('add'));
el.removeBtn.addEventListener('click', removeActive);
el.clearBtn.addEventListener('click', async () => {
  if (!canEdit()) return;
  await clearImage();
  el.dropzone.focus();
});
el.fileInput.addEventListener('change', () => {
  const files = Array.from(el.fileInput.files || []);
  el.fileInput.value = '';
  addFiles(files, pickMode);
  pickMode = 'add';
});

// Whole-window drag and drop
let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  el.dropOverlay.classList.add('show');
});
window.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) el.dropOverlay.classList.remove('show');
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  el.dropOverlay.classList.remove('show');
  const files = Array.from(e.dataTransfer.files || []);
  addFiles(files, incomingMode(files.length));
});

window.addEventListener('paste', (e) => {
  const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
  const img = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
  if (!img) {
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    if (decodeLook(text)) { e.preventDefault(); applyLook(text); }
    return;
  }
  e.preventDefault();
  const f = img.getAsFile();
  const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  f.shotName = f.name && f.name !== 'image.png' ? f.name : `Pasted image.${ext}`;
  addFiles([f], incomingMode(1));
});

const LOOK_KEYS = ['deviceId', 'colorId', 'style', 'clayColor', 'viewId', 'orientation', 'fit', 'glare', 'cleanBar', 'background', 'shadow', 'format', 'panorama', 'scale', 'padding', 'urlText', 'captionTone'];
const LOOK_CODE = /(?:^|#look=)v1\.([\w-]+)$/;
const round2 = (v) => Math.round(v * 100) / 100;

function lookCode() {
  const look = Object.fromEntries(LOOK_KEYS.map((k) => [k, state[k]]));
  if (state.viewId === 'free') {
    const { az, el: elev } = stage.targetParams();
    Object.assign(look, { lastPreset: state.lastPreset, orbit: { az: round2(az), el: round2(elev) } });
  }
  const bytes = new TextEncoder().encode(JSON.stringify(look));
  return 'v1.' + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeLook(text) {
  const m = LOOK_CODE.exec(String(text || '').trim());
  if (!m) return null;
  try {
    const bytes = Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const look = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return isObject(look) ? look : null;
  } catch (e) {
    return null;
  }
}

async function applyLook(text, { animate = true } = {}) {
  const { caption, orbit, ...patch } = validPatch(decodeLook(text), state.deviceId);
  if (!Object.keys(patch).length) return false;
  if (!canEdit()) { toast(STILL_WORKING); return false; }
  editing = true;
  try {
    if ('orientation' in patch) for (const s of shots) delete s.orientation;
    await setState(patch, { animate });
    if (orbit) orbitTo(orbit.az, orbit.el);
  } finally {
    editing = false;
  }
  toast('Look applied.');
  return true;
}

function applyUrlLook(opts) {
  const hash = location.hash;
  if (!hash.startsWith('#look=')) return Promise.resolve(false);
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { location.hash = ''; }
  return applyLook(hash, opts);
}

function shareLook() {
  const code = lookCode();
  const embedded = exporter.isEmbedded();
  const page = location.href.split('#')[0].replace(/^(https?:.*\/)index\.html(?=$|\?)/, '$1');
  const text = embedded ? code : `${page}#look=${code}`;
  let copied;
  try { copied = navigator.clipboard.writeText(text); } catch (e) { copied = Promise.reject(e); }
  copied.then(
    () => toast(embedded ? 'Code copied. Paste it into Frame to apply the look.' : 'Link copied. It carries the look, not your screenshot.'),
    () => showLookModal(text, embedded)
  );
}

// ---------------------------------------------------------------------------
// UI construction
// ---------------------------------------------------------------------------
const ICONS = {
  iphone: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="17.5" y="5.5" width="21" height="45" rx="5"/><rect x="24.5" y="9" width="7" height="2.4" rx="1.2" fill="currentColor" stroke="none"/></svg>',
  android: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="17.5" y="5.5" width="21" height="45" rx="3.6"/><circle cx="28" cy="10" r="1.3" fill="currentColor" stroke="none"/></svg>',
  ipad: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="9.5" y="11.5" width="37" height="33" rx="3.5"/><rect x="12.5" y="14.5" width="31" height="27" rx="1" stroke-opacity="0.45"/></svg>',
  'android-tablet': '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="6.5" y="14.5" width="43" height="27" rx="5"/><rect x="10.5" y="19.5" width="35" height="18.5" rx="1.5" stroke-opacity="0.45"/><circle cx="28" cy="17" r="1.1" fill="currentColor" stroke="none"/></svg>',
  macbook: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11.5 37V16.5a2.5 2.5 0 012.5-2.5h28a2.5 2.5 0 012.5 2.5V37"/><path d="M5.5 38.5h45v1.2a2.8 2.8 0 01-2.8 2.8H8.3a2.8 2.8 0 01-2.8-2.8z"/><rect x="25" y="14" width="6" height="2" rx="1" fill="currentColor" stroke="none"/></svg>',
  browser: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="7.5" y="12.5" width="41" height="31" rx="3"/><path d="M7.5 19.5h41"/><circle cx="11.5" cy="16" r="1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="16" r="1" fill="currentColor" stroke="none"/><circle cx="18.1" cy="16" r="1" fill="currentColor" stroke="none"/><rect x="22" y="14.6" width="17" height="2.8" rx="1.4" stroke-width="1"/></svg>'
};

function buildDeviceCards() {
  el.devices.innerHTML = '';
  for (const id of DEVICE_ORDER) {
    const m = DEVICES[id];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dev';
    b.dataset.device = id;
    b.innerHTML = `${ICONS[id] || ICONS.browser}<span>${m.label}</span>`;
    b.querySelector('svg').setAttribute('aria-hidden', 'true');
    b.addEventListener('click', () => { devicePicked = true; if (state.deviceId !== id) setState({ deviceId: id }); });
    el.devices.appendChild(b);
  }
}

function swatchKey() {
  return state.style === 'clay' ? 'clay' : state.deviceId;
}

function buildSwatches() {
  el.swatches.innerHTML = '';
  const clay = state.style === 'clay';
  const items = clay
    ? CLAY_COLORS.map((c) => ({ label: c.label, swatch: c.hex, data: ['hex', c.hex], patch: { clayColor: c.hex } }))
    : meta().colors.map((c) => ({ label: c.label, swatch: c.swatch, data: ['color', c.id], patch: { colorId: c.id } }));
  for (const c of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c.swatch;
    b.title = c.label;
    b.setAttribute('aria-label', clay ? `Clay ${c.label}` : c.label);
    b.dataset[c.data[0]] = c.data[1];
    b.addEventListener('click', () => setState(c.patch));
    el.swatches.appendChild(b);
  }
  el.swatches.dataset.key = swatchKey();
}

function buildViewChips() {
  el.views.innerHTML = '';
  VIEW_ORDER.forEach((id, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.view = id;
    b.innerHTML = VIEW_LABELS[id] + (i < 6 ? `<kbd aria-hidden="true">${i + 1}</kbd>` : '');
    if (id === 'free') b.title = 'Drag the preview to orbit freely';
    b.addEventListener('click', () => {
      if (id === 'free') nudgeOrbit();
      else setState({ viewId: id });
    });
    el.views.appendChild(b);
  });
}

function buildBackgroundControls() {
  for (const hex of SOLID_PRESETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = hex;
    b.title = hex;
    b.setAttribute('aria-label', `Background ${hex}`);
    b.dataset.hex = hex;
    b.addEventListener('click', () => setState({ background: { type: 'solid', color: hex } }));
    el.solidSwatches.appendChild(b);
  }
  for (const g of GRADIENTS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'grad';
    b.style.background = cssGradient(g);
    b.title = g.label;
    b.setAttribute('aria-label', `${g.label} gradient`);
    b.dataset.gradient = g.id;
    b.addEventListener('click', () => setState({ background: { type: 'gradient', gradientId: g.id } }));
    el.gradients.appendChild(b);
  }
  el.bgColor.addEventListener('input', () => setState({ background: { type: 'solid', color: el.bgColor.value.toUpperCase() } }));
  for (const input of [el.gradFrom, el.gradTo]) {
    input.addEventListener('input', () => setState({
      background: { type: 'gradient', gradientId: 'custom', from: el.gradFrom.value.toUpperCase(), to: el.gradTo.value.toUpperCase() }
    }));
  }
  el.bgSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-bg]');
    if (b) setState({ background: { type: b.dataset.bg } });
  });
}

function buildFormatSelect() {
  for (const f of FORMATS) {
    const o = document.createElement('option');
    o.value = f.id;
    o.textContent = f.label;
    el.format.appendChild(o);
  }
  el.format.addEventListener('change', () => setState({ format: el.format.value }));
}

function setFill(range) {
  const min = +range.min, max = +range.max;
  range.style.setProperty('--fill', `${((+range.value - min) / (max - min)) * 100}%`);
}

function wireControls() {
  el.resetView.addEventListener('click', resetView);
  el.gl.addEventListener('dblclick', resetView);
  el.gl.addEventListener('keydown', orbitByKey);
  el.styleSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-style]');
    if (b) setState({ style: b.dataset.style });
  });
  el.clayColor.addEventListener('input', () => setState({ clayColor: el.clayColor.value.toUpperCase() }));
  el.orient.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-orient]');
    if (!b) return;
    if (state.image) state.image.orientation = b.dataset.orient;
    setState({ orientation: b.dataset.orient });
  });
  for (const seg of [el.fitSeg, el.aspectNotice]) {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-fit]');
      if (b) setState({ fit: b.dataset.fit });
    });
  }
  el.glare.addEventListener('change', () => setState({ glare: el.glare.checked }));
  el.cleanBar.addEventListener('change', () => setState({ cleanBar: el.cleanBar.checked }));
  el.panorama.addEventListener('change', () => setState({ panorama: el.panorama.checked }));
  el.shadowOn.addEventListener('change', () => setState({ shadow: { on: el.shadowOn.checked } }));
  el.shadowStrength.addEventListener('input', () => {
    setFill(el.shadowStrength);
    setState({ shadow: { intensity: +el.shadowStrength.value / 100 } }, { animate: false });
  });
  el.padding.addEventListener('input', () => {
    setFill(el.padding);
    setState({ padding: +el.padding.value / 100 }, { animate: false });
  });
  el.scaleSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-scale]');
    if (b && !b.disabled) setState({ scale: +b.dataset.scale });
  });
  let urlTimer = 0;
  el.urlInput.addEventListener('input', () => {
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => {
      state.urlText = el.urlInput.value.slice(0, 40);
      if (device && device.setUrlText) device.setUrlText(state.urlText);
      stage.invalidate();
      persist();
    }, 150);
  });
  el.caption.addEventListener('input', () => setCaption(el.caption.value));
  el.captionTone.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tone]');
    if (b) setState({ captionTone: b.dataset.tone });
  });
  el.switchBtn.addEventListener('click', () => {
    const id = el.switchBtn.dataset.device;
    if (id) setState({ deviceId: id });
  });
  el.downloadBtn.addEventListener('click', doDownload);
  el.copyBtn.addEventListener('click', doCopy);
  el.downloadAllBtn.addEventListener('click', () => downloadSet(el.downloadAllBtn));
  el.shareBtn.addEventListener('click', shareLook);
  window.addEventListener('hashchange', () => applyUrlLook());
}

function resetView() {
  setState({ viewId: state.lastPreset || meta().defaultView });
}

function orbitTo(az, elev) {
  const lim = ORBIT_LIMITS[meta().viewSet] || ORBIT_LIMITS.slab;
  state.viewId = 'free';
  stage.setTarget({ ...stage.targetParams(), az, el: clamp(elev, lim.min, lim.max) }, { animate: false, free: true });
  retarget({ animate: false });
  syncUI();
  persist();
}

const ORBIT_KEYS = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function orbitByKey(e) {
  const dir = ORBIT_KEYS[e.key];
  if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault();
  const step = e.shiftKey ? 15 : 5;
  const { az, el: elev } = stage.targetParams();
  orbitTo(az + dir[0] * step, elev + dir[1] * step);
  el.hint.classList.add('gone');
}

/** "Free orbit" chip: switch to free mode and turn the device 20 degrees so the change is visible. */
function nudgeOrbit() {
  const lim = meta().viewSet === 'laptop' ? 45 : 60;
  state.viewId = 'free';
  const spec = shadowSpecFor(currentPreset());
  stage.setShadow({ on: state.shadow.on, intensity: state.shadow.intensity, ...spec });
  const t = computeTarget();
  t.az += t.az > lim - 20 ? -20 : 20;
  stage.setTarget(frameTarget(t), { animate: true, free: true });
  syncNeighbours();
  el.hint.classList.add('gone');
  syncUI();
  persist();
}

// ---------------------------------------------------------------------------
// Export actions
// ---------------------------------------------------------------------------
let busy = false;
let exportFocus = null;
function syncExportButtons() {
  for (const b of [el.downloadBtn, el.copyBtn, el.downloadAllBtn]) b.disabled = busy || glLost;
  const fixed = !!formatOf(state.format).fixed;
  el.scaleSeg.querySelectorAll('button').forEach((b) => { b.disabled = busy || fixed; });
}
const isStoreSet = () => state.format === STORE_SET;
const buttonLabel = (btn) => (btn === el.downloadBtn ? (isStoreSet() ? 'Download store set' : panoramaActive() ? 'Download panorama' : 'Download PNG') : btn === el.copyBtn ? 'Copy image' : `Download all ${shots.length} as ZIP`);
function setBusy(btn, on) {
  if (on) exportFocus = document.activeElement;
  busy = on;
  syncExportButtons();
  btn.classList.toggle('busy', on);
  btn.querySelector('.lbl').textContent = on ? 'Rendering' : buttonLabel(btn);
  if (!on && exportFocus && document.activeElement === document.body) exportFocus.focus();
}

async function doDownload() {
  if (isStoreSet() || panoramaActive()) return downloadSet(el.downloadBtn);
  if (busy || glLost) return;
  setBusy(el.downloadBtn, true);
  await new Promise((r) => setTimeout(r, 30)); // let the button state paint
  try {
    const { w, h } = outputSize();
    await exporter.downloadPNG(w, h);
  } catch (e) {
    console.error('Export failed:', e);
    toast(exporter.EXPORT_FAILED);
  } finally {
    setBusy(el.downloadBtn, false);
  }
}

function shotFileName(list, i, size) {
  const name = exporter.setFileName(i, list.length, list[i] ? list[i].name : 'screen');
  return size ? `${size.folder}/${name}` : name;
}

async function renderShots(options) {
  renderingSet = true;
  try {
    return await (panoramaActive() ? renderPanorama(options) : renderEach(options));
  } finally {
    renderingSet = false;
  }
}

async function renderEach({ onStart = () => {}, onFile }) {
  const store = isStoreSet();
  const { image: active, orientation } = state;
  const list = shots.length ? shots.slice() : [null];
  const total = list.length * (store ? storeSizes().length : 1);
  let done = 0, reduced = null;
  try {
    for (let i = 0; i < list.length; i++) {
      if (list[i] !== state.image) await activate(list[i], { animate: false });
      const sizes = store ? storeSizes() : [null];
      for (let j = 0; j < sizes.length; j++) {
        onStart(++done, total);
        storeIndex = j;
        if (store) retarget({ animate: false });
        await stage.nextFrame();
        const { w, h } = outputSize();
        const g = exporter.guardSize(w, h);
        if (g.reduced) reduced = g;
        await onFile(shotFileName(list, i, sizes[j]), await exporter.renderPNG(w, h));
      }
    }
  } finally {
    storeIndex = 0;
    if (state.image !== active || state.orientation !== orientation) await activate(active, { animate: false, patch: { orientation } }).catch(() => {});
    else if (store) retarget({ animate: false });
  }
  return reduced;
}

async function renderPanorama({ frame = null, onStart = () => {}, onFile }) {
  const store = isStoreSet();
  const list = shots.slice();
  const sizes = store && frame === null ? storeSizes() : [null];
  const slots = panoramaSlots(list.length);
  const needed = list.map((_, k) => list.some((_, f) => (frame === null || f === frame) && panoramaTouches(slots, k, f)));
  const total = needed.filter(Boolean).length * sizes.length;
  const strips = [];
  let done = 0, reduced = null;
  try {
    for (let k = 0; k < list.length; k++) {
      if (!needed[k]) continue;
      await withShotScreen(list[k], async () => {
        for (let j = 0; j < sizes.length; j++) {
          onStart(++done, total);
          storeIndex = j;
          if (sizes[j]) retarget({ animate: false });
          await stage.nextFrame();
          const { w, h } = outputSize();
          const g = exporter.guardSize(w, h);
          if (g.reduced) reduced = g;
          if (!strips[j]) strips[j] = exporter.panoramaStrip(list.map((s, f) => ({ text: s.caption, color: frameCaptionColour(f, g.w / g.h) })), g.w, g.h, frame);
          for (const { index, blob } of await strips[j].add(k)) await onFile(shotFileName(list, index, sizes[j]), blob);
        }
      });
    }
  } finally {
    strips.forEach((strip) => strip.dispose());
    storeIndex = 0;
    if (sizes[0]) retarget({ animate: false });
  }
  return reduced;
}

async function panoramaFrameBlob() {
  let frameBlob = null;
  await renderShots({ frame: shots.indexOf(state.image), onFile: (name, blob) => { frameBlob = blob; } });
  return frameBlob;
}

async function downloadSet(btn) {
  const store = isStoreSet();
  if (busy || glLost || editing || (!store && shots.length < 2)) return;
  const label = btn.querySelector('.lbl');
  setBusy(btn, true);
  // The look must not change half-way through a set.
  el.settings.inert = el.stage.inert = true;
  try {
    const files = [];
    const reduced = await renderShots({
      onStart: (n, total) => { label.textContent = el.progress.textContent = `Rendering ${n} of ${total}`; },
      onFile: (name, blob) => { files.push({ name, blob }); }
    });
    label.textContent = el.progress.textContent = 'Saving';
    await exporter.downloadSet(files, reduced, store ? 'store-set' : 'mockups');
  } catch (e) {
    console.error('Export failed:', e);
    toast(exporter.EXPORT_FAILED);
  } finally {
    el.progress.textContent = '';
    el.settings.inert = el.stage.inert = false;
    setBusy(btn, false);
  }
}

/** Keep synchronous: copyPNG calls clipboard.write before any await (user activation). */
function doCopy() {
  if (busy || glLost) return;
  const { w, h } = outputSize();
  const strip = panoramaActive();
  setBusy(el.copyBtn, true);
  el.settings.inert = el.stage.inert = strip;
  exporter.copyPNG(w, h, strip ? panoramaFrameBlob : null).finally(() => {
    el.settings.inert = el.stage.inert = false;
    setBusy(el.copyBtn, false);
  });
}

// ---------------------------------------------------------------------------
// Sync UI from state
// ---------------------------------------------------------------------------
function pressed(container, attr, value) {
  container.querySelectorAll(`[data-${attr}]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[attr] === String(value))));
}

function ratio(a) { return `${a.toFixed(2)}:1`; }

function syncNotice() {
  const show = !!state.image && mismatch > 0.03;
  el.aspectNotice.hidden = !show;
  if (!show) return;
  const sa = screenAspect(meta(), effOrientation());
  el.aspectText.textContent = `This image is ${ratio(imageAspect)} but the screen is ${ratio(sa)}.`;
  pressed(el.aspectNotice, 'fit', state.fit);
  // Another device that fits within 3%
  let best = null;
  for (const id of DEVICE_ORDER) {
    if (id === state.deviceId) continue;
    const gap = deviceGap(DEVICES[id], state.image.width, state.image.height);
    if (gap <= 0.03 && (!best || gap < best.gap)) best = { id, gap };
  }
  el.switchBtn.hidden = !best;
  if (best) {
    el.switchBtn.textContent = `Switch to ${DEVICES[best.id].label}`;
    el.switchBtn.dataset.device = best.id;
  }
}

function syncViewUI() {
  pressed(el.views, 'view', state.viewId);
}

function syncSize() {
  const { w, h } = outputSize();
  const txt = `${w} × ${h} px`;
  el.badge.textContent = txt;
  el.sizeLine.textContent = txt;
}

function cssGradient(g) {
  return `linear-gradient(${g.angle}deg, ${g.a}, ${g.b})`;
}

function showColour(input, hex) {
  if (input.value.toUpperCase() !== hex.toUpperCase()) input.value = hex.toLowerCase();
}

function syncBackground() {
  const bg = state.background;
  const fb = el.frameBg;
  const gradient = resolveGradient(bg);
  fb.classList.toggle('checker', bg.type === 'transparent');
  const strip = panoramaActive();
  if (bg.type === 'solid') fb.style.background = bg.color;
  else if (bg.type === 'gradient') fb.style.background = cssGradient(strip ? { ...gradient, angle: PANORAMA.angle } : gradient);
  else fb.style.background = '';
  fb.style.backgroundSize = strip ? `${shots.length * 100}% 100%` : '';
  fb.style.backgroundPosition = strip ? `${(shots.indexOf(state.image) / (shots.length - 1)) * 100}% 0` : '';
  pressed(el.bgSeg, 'bg', bg.type);
  const opaque = !!formatOf(state.format).opaque;
  el.bgSeg.querySelector('[data-bg=transparent]').disabled = opaque;
  el.bgNote.hidden = !opaque;
  el.solidRow.hidden = bg.type !== 'solid';
  el.gradientRow.hidden = bg.type !== 'gradient';
  pressed(el.solidSwatches, 'hex', bg.color.toUpperCase());
  pressed(el.gradients, 'gradient', bg.gradientId);
  showColour(el.bgColor, bg.color);
  showColour(el.gradFrom, gradient.a);
  showColour(el.gradTo, gradient.b);
}

function syncShots() {
  const many = shots.length > 1;
  el.addBtn.hidden = !shots.length || shots.length >= MAX_SHOTS;
  el.clearBtn.hidden = el.shots.hidden = !many;
  el.downloadAllBtn.hidden = !many || isStoreSet() || panoramaActive();
  if (!busy) for (const b of [el.downloadBtn, el.downloadAllBtn]) b.querySelector('.lbl').textContent = buttonLabel(b);
  const have = Array.from(el.shots.children);
  if (!many) { el.shots.textContent = ''; return; }
  if (have.length !== shots.length || have.some((b, i) => b.shot !== shots[i])) {
    const focused = have.indexOf(document.activeElement);
    el.shots.textContent = '';
    for (const s of shots) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'shot';
      b.shot = s;
      b.title = s.name;
      b.setAttribute('aria-label', s.name);
      const im = document.createElement('img');
      im.src = s.thumb;
      im.alt = '';
      b.appendChild(im);
      b.addEventListener('click', () => { if (canEdit() && state.image !== s) activate(s).catch(() => toast(UNSUPPORTED)); });
      el.shots.appendChild(b);
    }
    if (focused >= 0) el.shots.children[Math.min(focused, shots.length - 1)].focus();
  }
  for (const b of el.shots.children) b.setAttribute('aria-pressed', String(b.shot === state.image));
}

function syncUI() {
  const m = meta();
  pressed(el.devices, 'device', state.deviceId);
  const clay = state.style === 'clay';
  pressed(el.styleSeg, 'style', state.style);
  if (el.swatches.dataset.key !== swatchKey()) buildSwatches();
  el.clayColor.hidden = !clay;
  if (clay) {
    pressed(el.swatches, 'hex', state.clayColor);
    showColour(el.clayColor, state.clayColor);
    const preset = CLAY_COLORS.find((c) => c.hex === state.clayColor);
    el.colourName.textContent = preset ? preset.label : state.clayColor;
  } else {
    pressed(el.swatches, 'color', state.colorId);
    const col = m.colors.find((c) => c.id === state.colorId);
    el.colourName.textContent = col ? col.label : '';
  }
  el.secAddress.hidden = m.kind !== 'browser';
  if (document.activeElement !== el.urlInput) el.urlInput.value = state.urlText;
  syncViewUI();
  el.orient.hidden = !m.supportsLandscape;
  pressed(el.orient, 'orient', state.orientation);
  pressed(el.fitSeg, 'fit', state.fit);
  // Under the notch the image already fits edge to edge, so there is nothing to choose.
  const strip = !!state.image && notchStrip(m, state.image.width, state.image.height) > 0;
  el.fitSeg.querySelectorAll('button').forEach((b) => { b.disabled = strip; });
  el.glare.checked = !!state.glare;
  el.cleanRow.hidden = !canCleanBar();
  el.cleanBar.checked = state.cleanBar;
  syncBackground();
  el.shadowOn.checked = state.shadow.on;
  el.shadowStrength.value = Math.round(state.shadow.intensity * 100);
  el.shadowStrength.disabled = !state.shadow.on;
  el.shadowOut.textContent = `${Math.round(state.shadow.intensity * 100)}%`;
  setFill(el.shadowStrength);
  el.format.value = state.format;
  el.format.querySelector(`[value="${STORE_SET}"]`).disabled = !STORE_SIZES[state.deviceId];
  el.panoramaRow.hidden = !panoramaFits();
  el.panorama.checked = state.panorama;
  el.panoramaNote.textContent = panoramaReady() ? 'Devices drift across the frames so the set reads as one strip.'
    : shots.length > 1 ? 'Joins portrait screenshots into one strip. Switch every screenshot to Portrait to see it.'
      : `Joins two or more portrait screenshots into one strip. Add ${shots.length ? 'one more' : 'screenshots'} to see it.`;
  const minPad = Math.round(presetParams().pad * 100);
  const pad = Math.max(Math.round(state.padding * 100), minPad);
  el.padding.min = minPad;
  el.padding.value = pad;
  el.paddingOut.textContent = `${pad}%`;
  setFill(el.padding);
  if (el.caption.value !== captionText()) el.caption.value = captionText();
  pressed(el.captionTone, 'tone', state.captionTone);
  pressed(el.scaleSeg, 'scale', formatOf(state.format).fixed ? 1 : state.scale);
  syncExportButtons();
  syncShots();
  el.dropzone.hidden = !!state.image;
  el.fileCard.hidden = !state.image;
  if (state.image) {
    el.fileName.textContent = state.image.name;
    el.fileName.title = state.image.name;
    el.fileSize.textContent = `${state.image.width} × ${state.image.height} px`;
    if (state.image.thumb && el.fileThumb.src !== state.image.thumb) el.fileThumb.src = state.image.thumb;
  }
  syncNotice();
  syncSize();
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  const t = e.target;
  const typing = t && (t.tagName === 'INPUT' && !['checkbox', 'range', 'radio', 'button', 'color'].includes(t.type) || t.tagName === 'TEXTAREA' || t.isContentEditable || t.tagName === 'SELECT');
  if (e.key === 'Escape' && !el.saveModal.hidden) { closeSaveModal(); return; }
  if (!el.saveModal.hidden) return;
  if (typing || (busy && el.settings.inert)) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'z' && toastAction) { e.preventDefault(); runToastAction(); return; }
  if (mod && !e.shiftKey && e.key.toLowerCase() === 's') { e.preventDefault(); doDownload(); return; }
  if (mod && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); doCopy(); return; }
  if (mod || e.altKey) return;
  if (/^[1-6]$/.test(e.key)) { setState({ viewId: PRESET_IDS[+e.key - 1] }); return; }
  if (e.key === 'r' || e.key === 'R') resetView();
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
buildDeviceCards();
buildViewChips();
buildBackgroundControls();
buildFormatSelect();
wireControls();
if (!meta().supportsLandscape) state.orientation = DEVICES[state.deviceId].defaultOrientation;
syncCaption();
buildCurrentDevice();
retarget({ animate: false });
syncUI();
new ResizeObserver(() => syncNeighbours()).observe(el.stage);

window.__frameBooted = true;
el.stageError.hidden = true;
document.documentElement.classList.remove('boot-failed');

const ready = applyUrlLook({ animate: false }).then(() => stage.nextFrame()).then(() => {
  el.loading.classList.add('done');
  setTimeout(() => el.loading.remove(), 400);
});

// ---------------------------------------------------------------------------
// Test hooks
// ---------------------------------------------------------------------------
async function apply(patch) {
  await setState(patch, { animate: false });
  await stage.nextFrame();
}

function base64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

window.__mockup = {
  ready,
  devices: DEVICE_ORDER.slice(),
  views: VIEW_ORDER.slice(),
  list: () => ({ devices: DEVICE_ORDER.slice(), views: PRESET_IDS.slice() }),
  async setDevice(id) {
    if (!DEVICES[id]) throw new Error('Unknown device: ' + id);
    await apply({ deviceId: id });
  },
  async setView(id, opts = {}) {
    const animate = opts.animate === true;
    if (id === 'landscape') {
      if (!meta().supportsLandscape) throw new Error('Landscape is not available for ' + state.deviceId);
      await setState({ orientation: 'landscape', viewId: 'front' }, { animate });
    } else {
      if (!VIEW_ORDER.includes(id)) throw new Error('Unknown view: ' + id);
      await setState({ viewId: id }, { animate });
    }
    await stage.nextFrame();
  },
  async setOrientation(o) {
    if (o !== 'portrait' && o !== 'landscape') throw new Error('Unknown orientation: ' + o);
    await apply({ orientation: o });
  },
  async setColor(id) {
    if (!meta().colors.some((c) => c.id === id)) throw new Error('Unknown colour: ' + id);
    await apply({ colorId: id });
  },
  async setStyle(style, clayColor) {
    if (!STYLES.includes(style)) throw new Error('Unknown style: ' + style);
    if (clayColor !== undefined && !isHex(clayColor)) throw new Error('Unknown clay colour: ' + clayColor);
    await apply(clayColor === undefined ? { style } : { style, clayColor: clayColor.toUpperCase() });
  },
  async setFit(mode) {
    if (mode !== 'fill' && mode !== 'fit') throw new Error('Unknown fit: ' + mode);
    await apply({ fit: mode });
  },
  async setGlare(on) { await apply({ glare: !!on }); },
  async setCleanBar(on) { await apply({ cleanBar: !!on }); },
  async setPanorama(on) { await apply({ panorama: !!on }); },
  async setShadow(on, intensity = 1) { await apply({ shadow: { on: !!on, intensity: clamp(+intensity, 0, 1.5) } }); },
  async setPadding(p) { await apply({ padding: clamp(+p, 0.04, 0.25) }); },
  async setCaption(text) {
    setCaption(text, { animate: false });
    syncUI();
    await stage.nextFrame();
  },
  async setCaptionTone(tone) {
    if (!CAPTION_TONES.includes(tone)) throw new Error('Unknown caption colour: ' + tone);
    await apply({ captionTone: tone });
  },
  async setBackground(spec) {
    if (spec === 'transparent') return apply({ background: { type: 'transparent' } });
    if (isHex(spec)) return apply({ background: { type: 'solid', color: spec.toUpperCase() } });
    if (spec && spec.gradient && GRADIENTS.some((g) => g.id === spec.gradient)) return apply({ background: { type: 'gradient', gradientId: spec.gradient } });
    if (spec && isHex(spec.from) && isHex(spec.to)) return apply({ background: { type: 'gradient', gradientId: 'custom', from: spec.from.toUpperCase(), to: spec.to.toUpperCase() } });
    throw new Error('Unknown background: ' + JSON.stringify(spec));
  },
  async setFormat(id, scale = 1) {
    if (!FORMATS.some((f) => f.id === id)) throw new Error('Unknown format: ' + id);
    if (![1, 2, 4].includes(scale)) throw new Error('Unknown scale: ' + scale);
    await apply({ format: id, scale });
  },
  async setOrbit(azDeg, elDeg) {
    orbitTo(+azDeg, +elDeg);
    await stage.nextFrame();
  },
  async loadImageFromURL(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Fetch failed: ' + res.status);
    let blob = await res.blob();
    if (!ACCEPTED_TYPES.includes(blob.type)) {
      const sniff = /\.jpe?g($|\?)/i.test(url) ? 'image/jpeg' : /\.webp($|\?)/i.test(url) ? 'image/webp' : /\.png($|\?)/i.test(url) ? 'image/png' : '';
      if (sniff) blob = new Blob([blob], { type: sniff });
    }
    const name = url.startsWith('data:') ? 'Image' : decodeURIComponent(url.split('/').pop().split('?')[0] || 'Image');
    const ok = await loadBlob(blob, name);
    if (!ok) throw new Error('Unsupported image');
    await stage.nextFrame();
  },
  async clearImage() { await clearImage(false); await stage.nextFrame(); },
  lookCode: () => lookCode(),
  async applyLook(codeOrLink) {
    const applied = await applyLook(codeOrLink, { animate: false });
    await stage.nextFrame();
    return applied;
  },
  renderToDataURL: (w, h) => exporter.renderToDataURL(w, h),
  async renderFiles({ captions = [], orientation, save } = {}) {
    if (!canEdit() || glLost) throw new Error('Frame is busy');
    if (orientation && orientation !== 'portrait' && orientation !== 'landscape') throw new Error('Unknown orientation: ' + orientation);
    shots.forEach((s, i) => {
      if (typeof captions[i] === 'string') s.caption = captions[i].slice(0, CAPTION.maxLength);
      if (orientation) s.orientation = orientation;
    });
    await activate(state.image, { animate: false, patch: orientation ? { orientation } : {} });
    const files = [];
    const keep = save || ((name, data) => { files.push({ name, data }); });
    await renderShots({ onFile: async (name, blob) => keep(name, await base64(blob)) });
    return files;
  },
  getState() {
    const { image, ...rest } = state;
    const copy = JSON.parse(JSON.stringify(rest));
    copy.image = image ? { name: image.name, width: image.width, height: image.height } : null;
    const out = outputSize();
    copy.frame = { w: out.w, h: out.h };
    copy.frameCount = stage.frameCount;
    copy.caption = captionText();
    copy.mismatch = mismatch;
    copy.canCleanBar = canCleanBar();
    copy.panoramaActive = panoramaActive();
    copy.shots = shots.map((s) => s.name);
    copy.openBitmaps = shots.filter((s) => s.bitmap).length;
    copy.params = stage.targetParams();
    copy.busy = !canEdit();
    return copy;
  }
};
