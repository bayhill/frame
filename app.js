// Bootstrap, state store, UI wiring and test hooks.
import { Stage } from './stage.js';
import {
  VIEW_ORDER, VIEW_LABELS, PRESET_IDS, SHADOWS, FORMATS, GRADIENTS, SOLID_PRESETS, AUTO_LONG_EDGE, viewParams
} from './views.js';
import { composeScreenCanvas, findStatusBar, makeScreenTexture, decodeImage, logicalSize, screenAspect, ACCEPTED_TYPES } from './screen.js';
import { makeDemoCanvas, demoKindFor } from './demo.js';
import * as exporter from './export.js';

// ---------------------------------------------------------------------------
// Devices module. The stub is used only when asked for with ?stub (development).
// ---------------------------------------------------------------------------
const params = new URLSearchParams(location.search);
const usingStub = params.has('stub');

/** Show the stage error state and stop booting. Never resolves. */
function bootFailed(err, kind) {
  if (typeof window.__frameBootError === 'function') window.__frameBootError(err, kind);
  else console.error('Frame could not start:', err);
  window.__mockup = { ready: Promise.resolve(false), error: String((err && err.message) || err), usingStub };
  return new Promise(() => {});
}

let devicesModule;
try {
  devicesModule = await import(usingStub ? './devices.stub.js' : './devices.js');
  if (!devicesModule.DEVICES || typeof devicesModule.buildDevice !== 'function') throw new Error('devices.js has no DEVICES or buildDevice export.');
} catch (e) {
  await bootFailed(e, 'models');
}
const { DEVICES, buildDevice } = devicesModule;
const DEVICE_ORDER = (devicesModule.DEVICE_ORDER || ['iphone', 'android', 'ipad', 'macbook', 'browser']).filter((id) => DEVICES[id]);

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------
const $ = (id) => document.getElementById(id);
const el = {
  stage: $('stage'), gl: $('gl'), shadow: $('shadow'), frameBg: $('frameBg'), outline: $('frameOutline'),
  badge: $('sizeBadge'), hint: $('orbitHint'), loading: $('loading'),
  dropzone: $('dropzone'), fileInput: $('fileInput'), fileCard: $('fileCard'), fileThumb: $('fileThumb'),
  fileName: $('fileName'), fileSize: $('fileSize'), replaceBtn: $('replaceBtn'), removeBtn: $('removeBtn'),
  aspectNotice: $('aspectNotice'), aspectText: $('aspectText'), switchBtn: $('switchBtn'),
  devices: $('devices'), swatches: $('swatches'), colourName: $('colourName'),
  secAddress: $('secAddress'), urlInput: $('urlInput'),
  views: $('views'), resetView: $('resetView'), orient: $('orient'),
  fitSeg: $('fitSeg'), glare: $('glare'), cleanRow: $('cleanRow'), cleanBar: $('cleanBar'),
  bgSeg: $('bgSeg'), solidRow: $('solidRow'), bgColor: $('bgColor'), solidSwatches: $('solidSwatches'), gradients: $('gradients'),
  shadowOn: $('shadowOn'), shadowStrength: $('shadowStrength'), shadowOut: $('shadowOut'),
  format: $('format'), padding: $('padding'), paddingOut: $('paddingOut'),
  scaleSeg: $('scaleSeg'), sizeLine: $('sizeLine'), downloadBtn: $('downloadBtn'), copyBtn: $('copyBtn'),
  dropOverlay: $('dropOverlay'), toast: $('toast'),
  saveModal: $('saveModal'), saveImg: $('saveImg'), saveClose: $('saveClose'), saveLink: $('saveLink'),
  saveCopy: $('saveCopy'), saveMeta: $('saveMeta'), saveHint: $('saveHint'),
  pasteKey: $('pasteKey'), pasteHint: $('pasteHint'), stageError: $('stageError')
};

const isMac = /Mac|iPhone|iPad/.test((navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent);
el.pasteKey.textContent = isMac ? 'Cmd+V' : 'Ctrl+V';
// Touch-only devices: no keyboard paste and no right-click.
const touchOnly = navigator.maxTouchPoints > 0 && !(window.matchMedia && window.matchMedia('(any-pointer: fine)').matches);
if (touchOnly) {
  el.pasteHint.hidden = true;
  el.saveHint.textContent = 'If the download does not start, press and hold the image to save it.';
}

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------
let toastTimer = 0;
let toastAction = null; // { label, run } while a toast with a button is showing
function hideToast() {
  clearTimeout(toastTimer);
  toastAction = null;
  el.toast.classList.remove('show', 'has-action');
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
const defaults = () => ({
  deviceId: 'iphone', colorId: DEVICES.iphone.defaultColor, viewId: 'tilt-left', orientation: 'portrait',
  fit: 'fill', glare: false, cleanBar: false,
  background: { type: 'transparent', color: '#F4F3F0', gradientId: 'mist' },
  shadow: { on: true, intensity: 1 }, format: 'auto', scale: 2, padding: 0.10, urlText: 'yourproduct.com',
  image: null
});

function loadPersisted() {
  const s = defaults();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return s;
    const p = JSON.parse(raw);
    if (p && DEVICES[p.deviceId]) {
      s.deviceId = p.deviceId;
      const meta = DEVICES[p.deviceId];
      s.colorId = meta.colors.some((c) => c.id === p.colorId) ? p.colorId : meta.defaultColor;
    }
    if (VIEW_ORDER.includes(p.viewId) && p.viewId !== 'free') s.viewId = p.viewId;
    if (p.orientation === 'portrait' || p.orientation === 'landscape') s.orientation = p.orientation;
    if (p.fit === 'fill' || p.fit === 'fit') s.fit = p.fit;
    s.glare = !!p.glare;
    s.cleanBar = p.cleanBar === true;
    if (p.background && ['transparent', 'solid', 'gradient'].includes(p.background.type)) {
      s.background.type = p.background.type;
      if (typeof p.background.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.background.color)) s.background.color = p.background.color.toUpperCase();
      if (GRADIENTS.some((g) => g.id === p.background.gradientId)) s.background.gradientId = p.background.gradientId;
    }
    if (p.shadow) s.shadow = { on: p.shadow.on !== false, intensity: clamp(+p.shadow.intensity || 0, 0, 1.5) };
    if (FORMATS.some((f) => f.id === p.format)) s.format = p.format;
    if ([1, 2, 4].includes(p.scale)) s.scale = p.scale;
    if (typeof p.padding === 'number') s.padding = clamp(p.padding, 0.04, 0.25);
    if (typeof p.urlText === 'string') s.urlText = p.urlText.slice(0, 40);
    if (p.lastPreset && PRESET_IDS.includes(p.lastPreset)) s.lastPreset = p.lastPreset;
  } catch (e) { /* storage unavailable */ }
  return s;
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
if (!state.lastPreset) state.lastPreset = state.viewId === 'free' ? DEVICES[state.deviceId].defaultView : state.viewId;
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
    stageEl: el.stage, glCanvas: el.gl, shadowCanvas: el.shadow, bgEl: el.frameBg, outlineEl: el.outline,
    onFree: () => {
      if (state.viewId !== 'free') { state.viewId = 'free'; syncViewUI(); persist(); }
      el.hint.classList.add('gone');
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
function showSaveModal({ url, blob, name, w, h }) {
  saveBlob = blob;
  saveReturnFocus = document.activeElement;
  el.saveImg.src = url;
  el.saveLink.href = url;
  el.saveLink.download = name;
  el.saveMeta.textContent = `${name} · ${w} × ${h} px`;
  el.saveModal.hidden = false;
  el.saveLink.focus();
}
function closeSaveModal() {
  if (el.saveModal.hidden) return;
  el.saveModal.hidden = true;
  const u = el.saveImg.getAttribute('src') || '';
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
  const f = [el.saveClose, el.saveLink, el.saveCopy];
  const i = f.indexOf(document.activeElement);
  if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
  else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
});

let device = null;
let screenTex = null;
// One demo canvas at a time (current device kind and size); released when a screenshot is loaded.
let demoEntry = null; // { key, canvas }

function releaseDemo() {
  if (!demoEntry) return;
  demoEntry.canvas.width = demoEntry.canvas.height = 0;
  demoEntry = null;
}

function buildCurrentDevice() {
  const inst = buildDevice(state.deviceId, { colorId: state.colorId, urlText: state.urlText });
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
function canCleanBar() {
  return !!(state.image && state.image.statusBar) && meta().kind === 'phone' && effOrientation() === 'portrait'
    && Math.abs(state.image.width / state.image.height / screenAspect(meta(), 'portrait') - 1) <= 0.03;
}

function recomposeScreen() {
  if (!device) return;
  const m = meta();
  const orientation = effOrientation();
  if (state.image) releaseDemo();
  const source = state.image ? state.image.bitmap : demoSource(m, orientation);
  const res = composeScreenCanvas({
    source, device: m, orientation, fit: state.fit, maxTextureSize: stage.renderer.capabilities.maxTextureSize,
    statusBar: state.cleanBar && canCleanBar() ? state.image.statusBar : null
  });
  const tex = makeScreenTexture(res.canvas, stage.renderer);
  device.setScreenTexture(tex);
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

function autoOrientation(m) {
  if (!m.supportsLandscape) return state.orientation;
  if (!state.image) return m.defaultOrientation;
  const ia = state.image.width / state.image.height;
  const dp = Math.abs(Math.log(ia / screenAspect(m, 'portrait')));
  const dl = Math.abs(Math.log(ia / screenAspect(m, 'landscape')));
  if (Math.abs(dp - dl) < 1e-3) return state.orientation;
  return dl < dp ? 'landscape' : 'portrait';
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

function computeTarget({ keepOrbit = false } = {}) {
  const m = meta();
  const presetId = currentPreset();
  const preset = viewParams(m.viewSet, presetId) || viewParams(m.viewSet, 'front');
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
  const fmt = FORMATS.find((f) => f.id === state.format) || FORMATS[0];
  t.frameAspect = fmt.id === 'auto' ? stage.computeAutoAspect(t) : fmt.w / fmt.h;
  return t;
}

function retarget({ animate = true, keepOrbit = false, tweenKeys } = {}) {
  const spec = shadowSpecFor(currentPreset());
  stage.setShadow({ on: state.shadow.on, intensity: state.shadow.intensity, ...spec });
  const t = computeTarget({ keepOrbit });
  const opts = { animate, free: state.viewId === 'free', keepOrbit: keepOrbit && state.viewId === 'free' };
  if (tweenKeys) opts.tweenKeys = tweenKeys;
  stage.setTarget(t, opts);
  syncSize();
}

function outputSize() {
  const fmt = FORMATS.find((f) => f.id === state.format) || FORMATS[0];
  if (fmt.fixed) return { w: fmt.w, h: fmt.h };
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

  const deviceChanged = 'deviceId' in patch && patch.deviceId !== prev.deviceId;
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
    if (device && state.colorId !== prev.colorId) device.setColor(state.colorId);
    if (device && state.glare !== prev.glare) device.setGlare(!!state.glare);
    const reTex = 'image' in patch || state.fit !== prev.fit || state.cleanBar !== prev.cleanBar || effOrientationOf(prev) !== effOrientation();
    if (reTex) recomposeScreen();
    const needsRetarget = ['viewId', 'orientation', 'padding', 'format', 'image', 'shadow'].some((k) => k in patch) || reTex;
    if (needsRetarget) retarget({ animate });
    else stage.invalidate();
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
function deviceGap(m, aspect) {
  const gaps = (m.supportsLandscape ? ['portrait', 'landscape'] : ['portrait']).map((o) => aspectGap(aspect, screenAspect(m, o)));
  return Math.min(...gaps);
}

/** The device a new screenshot clearly belongs on, or null to stay put. */
function betterDevice(w, h) {
  const aspect = w / h;
  if (deviceGap(meta(), aspect) <= 0.2) { devicePicked = false; return null; }
  if (devicePicked) return null;
  let best = null;
  for (const id of DEVICE_ORDER) {
    const gap = deviceGap(DEVICES[id], aspect);
    if (gap <= 0.12 && (!best || gap < best.gap)) best = { id, gap };
  }
  if (!best) return null;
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

/** autoDevice: move to the device the screenshot fits (drop, paste and browse only, never the test hooks). */
async function loadBlob(blob, name = 'Screenshot', { autoDevice = false } = {}) {
  if (!blob || !ACCEPTED_TYPES.includes(blob.type)) {
    toast('That file type is not supported. Use PNG, JPG or WebP.');
    return false;
  }
  let bitmap;
  try {
    bitmap = await decodeImage(blob);
  } catch (e) {
    toast('That file type is not supported. Use PNG, JPG or WebP.');
    return false;
  }
  if (state.image && state.image.bitmap && state.image.bitmap.close) state.image.bitmap.close();
  if (state.image && state.image.thumb) URL.revokeObjectURL(state.image.thumb);
  const thumb = URL.createObjectURL(blob);
  const image = { bitmap, name, width: bitmap.width, height: bitmap.height, thumb, statusBar: findStatusBar(bitmap) };
  const moveTo = autoDevice ? betterDevice(image.width, image.height) : null;
  if (!moveTo) {
    await setState({ image }, { animate: true });
    return true;
  }
  const undo = snapshotDevice();
  await setState({ image, deviceId: moveTo }, { animate: true });
  if (state.deviceId === moveTo && state.image === image) {
    toast(`Moved to ${DEVICES[moveTo].label} to fit your screenshot.`, { label: 'Undo', run: undo });
  }
  return true;
}

async function clearImage(animate = true) {
  if (state.image) {
    if (state.image.bitmap && state.image.bitmap.close) state.image.bitmap.close();
    if (state.image.thumb) URL.revokeObjectURL(state.image.thumb);
  }
  await setState({ image: null }, { animate });
}

el.dropzone.addEventListener('click', () => el.fileInput.click());
el.dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.fileInput.click(); }
});
el.replaceBtn.addEventListener('click', () => el.fileInput.click());
el.removeBtn.addEventListener('click', () => clearImage());
el.fileInput.addEventListener('change', () => {
  const f = el.fileInput.files && el.fileInput.files[0];
  if (f) loadBlob(f, f.name, { autoDevice: true });
  el.fileInput.value = '';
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
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) loadBlob(f, f.name, { autoDevice: true });
});

window.addEventListener('paste', (e) => {
  const items = Array.from((e.clipboardData && e.clipboardData.items) || []);
  const img = items.find((i) => i.kind === 'file' && i.type.startsWith('image/'));
  if (!img) return;
  e.preventDefault();
  const f = img.getAsFile();
  const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  loadBlob(f, f.name && f.name !== 'image.png' ? f.name : `Pasted image.${ext}`, { autoDevice: true });
});

// ---------------------------------------------------------------------------
// UI construction
// ---------------------------------------------------------------------------
const ICONS = {
  iphone: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="17.5" y="5.5" width="21" height="45" rx="5"/><rect x="24.5" y="9" width="7" height="2.4" rx="1.2" fill="currentColor" stroke="none"/></svg>',
  android: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="17.5" y="5.5" width="21" height="45" rx="3.6"/><circle cx="28" cy="10" r="1.3" fill="currentColor" stroke="none"/></svg>',
  ipad: '<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="9.5" y="11.5" width="37" height="33" rx="3.5"/><rect x="12.5" y="14.5" width="31" height="27" rx="1" stroke-opacity="0.45"/></svg>',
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

function buildSwatches() {
  const m = meta();
  el.swatches.innerHTML = '';
  for (const c of m.colors) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'swatch';
    b.style.background = c.swatch;
    b.title = c.label;
    b.setAttribute('aria-label', c.label);
    b.dataset.color = c.id;
    b.addEventListener('click', () => setState({ colorId: c.id }));
    el.swatches.appendChild(b);
  }
  el.swatches.dataset.device = m.id;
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
    b.style.background = `linear-gradient(${g.angle}deg, ${g.a}, ${g.b})`;
    b.title = g.label;
    b.setAttribute('aria-label', `${g.label} gradient`);
    b.dataset.gradient = g.id;
    b.addEventListener('click', () => setState({ background: { type: 'gradient', gradientId: g.id } }));
    el.gradients.appendChild(b);
  }
  el.bgColor.addEventListener('input', () => setState({ background: { type: 'solid', color: el.bgColor.value.toUpperCase() } }));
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
  el.orient.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-orient]');
    if (b) setState({ orientation: b.dataset.orient });
  });
  for (const seg of [el.fitSeg, el.aspectNotice]) {
    seg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-fit]');
      if (b) setState({ fit: b.dataset.fit });
    });
  }
  el.glare.addEventListener('change', () => setState({ glare: el.glare.checked }));
  el.cleanBar.addEventListener('change', () => setState({ cleanBar: el.cleanBar.checked }));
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
  el.switchBtn.addEventListener('click', () => {
    const id = el.switchBtn.dataset.device;
    if (id) setState({ deviceId: id });
  });
  el.downloadBtn.addEventListener('click', doDownload);
  el.copyBtn.addEventListener('click', doCopy);
}

function resetView() {
  setState({ viewId: state.lastPreset || meta().defaultView });
}

/** "Free orbit" chip: switch to free mode and turn the device 20 degrees so the change is visible. */
function nudgeOrbit() {
  const lim = meta().viewSet === 'laptop' ? 45 : 60;
  state.viewId = 'free';
  const spec = shadowSpecFor(currentPreset());
  stage.setShadow({ on: state.shadow.on, intensity: state.shadow.intensity, ...spec });
  const t = computeTarget();
  t.az += t.az > lim - 20 ? -20 : 20;
  const fmt = FORMATS.find((f) => f.id === state.format) || FORMATS[0];
  if (fmt.id === 'auto') t.frameAspect = stage.computeAutoAspect(t);
  stage.setTarget(t, { animate: true, free: true });
  el.hint.classList.add('gone');
  syncUI();
  persist();
}

// ---------------------------------------------------------------------------
// Export actions
// ---------------------------------------------------------------------------
let busy = false;
function syncExportButtons() {
  for (const b of [el.downloadBtn, el.copyBtn]) b.disabled = busy || glLost;
}
function setBusy(btn, on) {
  busy = on;
  syncExportButtons();
  btn.classList.toggle('busy', on);
  btn.querySelector('.lbl').textContent = on ? 'Rendering' : (btn === el.downloadBtn ? 'Download PNG' : 'Copy image');
}

async function doDownload() {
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

/** Keep synchronous: copyPNG calls clipboard.write before any await (user activation). */
function doCopy() {
  if (busy || glLost) return;
  const { w, h } = outputSize();
  setBusy(el.copyBtn, true);
  exporter.copyPNG(w, h).finally(() => setBusy(el.copyBtn, false));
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
    const m = DEVICES[id];
    const orients = m.supportsLandscape ? ['portrait', 'landscape'] : ['portrait'];
    for (const o of orients) {
      const mm = Math.abs(imageAspect / screenAspect(m, o) - 1);
      if (mm <= 0.03 && (!best || mm < best.mm)) best = { id, mm };
    }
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

function syncBackground() {
  const bg = state.background;
  const fb = el.frameBg;
  fb.classList.toggle('checker', bg.type === 'transparent');
  if (bg.type === 'solid') fb.style.background = bg.color;
  else if (bg.type === 'gradient') {
    const g = GRADIENTS.find((x) => x.id === bg.gradientId) || GRADIENTS[0];
    fb.style.background = `linear-gradient(${g.angle}deg, ${g.a}, ${g.b})`;
  } else fb.style.background = '';
  pressed(el.bgSeg, 'bg', bg.type);
  el.solidRow.hidden = bg.type !== 'solid';
  el.gradients.hidden = bg.type !== 'gradient';
  pressed(el.solidSwatches, 'hex', bg.color.toUpperCase());
  pressed(el.gradients, 'gradient', bg.gradientId);
  if (el.bgColor.value.toUpperCase() !== bg.color.toUpperCase()) el.bgColor.value = bg.color.toLowerCase();
}

function syncUI() {
  const m = meta();
  pressed(el.devices, 'device', state.deviceId);
  if (el.swatches.dataset.device !== m.id) buildSwatches();
  pressed(el.swatches, 'color', state.colorId);
  const col = m.colors.find((c) => c.id === state.colorId);
  el.colourName.textContent = col ? col.label : '';
  el.secAddress.hidden = m.kind !== 'browser';
  if (document.activeElement !== el.urlInput) el.urlInput.value = state.urlText;
  syncViewUI();
  el.orient.hidden = !m.supportsLandscape;
  pressed(el.orient, 'orient', state.orientation);
  pressed(el.fitSeg, 'fit', state.fit);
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
  el.padding.value = Math.round(state.padding * 100);
  el.paddingOut.textContent = `${Math.round(state.padding * 100)}%`;
  setFill(el.padding);
  const fmt = FORMATS.find((f) => f.id === state.format);
  pressed(el.scaleSeg, 'scale', fmt && fmt.fixed ? 1 : state.scale);
  el.scaleSeg.querySelectorAll('button').forEach((b) => { b.disabled = !!(fmt && fmt.fixed); });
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
  if (typing) return;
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
buildCurrentDevice();
retarget({ animate: false });
syncUI();

window.__frameBooted = true;
el.stageError.hidden = true;
document.documentElement.classList.remove('boot-failed');

const ready = stage.nextFrame().then(() => {
  el.loading.classList.add('done');
  setTimeout(() => el.loading.remove(), 400);
});

// ---------------------------------------------------------------------------
// Test hooks (SPEC 9.1)
// ---------------------------------------------------------------------------
async function apply(patch) {
  await setState(patch, { animate: false });
  await stage.nextFrame();
}

window.__mockup = {
  ready,
  usingStub,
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
  async setFit(mode) {
    if (mode !== 'fill' && mode !== 'fit') throw new Error('Unknown fit: ' + mode);
    await apply({ fit: mode });
  },
  async setGlare(on) { await apply({ glare: !!on }); },
  async setCleanBar(on) { await apply({ cleanBar: !!on }); },
  async setShadow(on, intensity = 1) { await apply({ shadow: { on: !!on, intensity: clamp(+intensity, 0, 1.5) } }); },
  async setPadding(p) { await apply({ padding: clamp(+p, 0.04, 0.25) }); },
  async setBackground(spec) {
    if (spec === 'transparent') return apply({ background: { type: 'transparent' } });
    if (typeof spec === 'string' && /^#[0-9a-f]{6}$/i.test(spec)) return apply({ background: { type: 'solid', color: spec.toUpperCase() } });
    if (spec && spec.gradient && GRADIENTS.some((g) => g.id === spec.gradient)) return apply({ background: { type: 'gradient', gradientId: spec.gradient } });
    throw new Error('Unknown background: ' + JSON.stringify(spec));
  },
  async setFormat(id, scale = 1) {
    if (!FORMATS.some((f) => f.id === id)) throw new Error('Unknown format: ' + id);
    if (![1, 2, 4].includes(scale)) throw new Error('Unknown scale: ' + scale);
    await apply({ format: id, scale });
  },
  async setOrbit(azDeg, elDeg) {
    const lim = meta().viewSet === 'laptop' ? [-4, 85] : [-80, 80];
    state.viewId = 'free';
    const cur = stage.targetParams();
    stage.setTarget({ ...cur, az: +azDeg, el: clamp(+elDeg, lim[0], lim[1]) }, { animate: false, free: true });
    retarget({ animate: false });
    syncUI();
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
  renderToDataURL: (w, h) => exporter.renderToDataURL(w, h),
  getState() {
    const { image, ...rest } = state;
    const copy = JSON.parse(JSON.stringify(rest));
    copy.image = image ? { name: image.name, width: image.width, height: image.height } : null;
    const out = outputSize();
    copy.frame = { w: out.w, h: out.h };
    copy.frameCount = stage.frameCount;
    copy.mismatch = mismatch;
    copy.canCleanBar = canCleanBar();
    copy.params = stage.targetParams();
    copy.usingStub = usingStub;
    return copy;
  }
};
