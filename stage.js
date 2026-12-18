// Renderer, environment, lights, group hierarchy, framing, orbit, transitions,
// on-demand render loop and the shadow layer.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SHADOWS, ORBIT_LIMITS, STUDIO } from './views.js';

const D2R = Math.PI / 180;
const TWEEN_KEYS = ['az', 'el', 'roll', 'rx', 'fov', 'orientAngle', 'frameAspect', 'padding', 'captionSpace'];
const STAGE_MARGIN = 32;
// Laptop framing: device points plus the footprint grown by 5% (the ground shadow is built to fade
// out within the padding beyond that, so it never steers or shrinks the composition).
const GROUND_FRAME_GROW = 1.05;
const GROUND_SHIFT_MM = 7;          // ground shadow sits this far towards the side opposite the key light
// Export limits. tile: the GL canvas never exceeds tile x tile during export (larger outputs are
// rendered in tiles). shadowSource: long edge of the alpha pass renderExportTiled offers for the
// drop shadow. Mutable for tests.
export const EXPORT = { tile: 2048, shadowSource: 1600 };

function shadowSourceSize(w, h) {
  const s = Math.min(1, EXPORT.shadowSource / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
}

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wrapDeg = (a) => ((((a + 180) % 360) + 360) % 360) - 180;

// ---------------------------------------------------------------------------
// Drop shadow from an alpha image (shared by preview and export).
// ---------------------------------------------------------------------------
let shadowMode = null; // 'offset' | 'fallback'

function detectShadowMode() {
  if (shadowMode) return shadowMode;
  try {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    const sq = document.createElement('canvas');
    sq.width = 64; sq.height = 64;
    const sx = sq.getContext('2d');
    sx.fillStyle = '#000'; sx.fillRect(0, 0, 64, 64);
    const OFF = 2 * c.width;
    ctx.shadowColor = 'rgba(0,0,0,1)';
    ctx.shadowBlur = 2;
    ctx.shadowOffsetX = OFF;
    ctx.shadowOffsetY = 0;
    ctx.drawImage(sq, 32 - OFF, 32);
    const a = ctx.getImageData(64, 64, 1, 1).data[3];
    shadowMode = a > 0 ? 'offset' : 'fallback';
  } catch (e) {
    shadowMode = 'fallback';
  }
  return shadowMode;
}

let fbCanvas = null;
/**
 * Draw soft shadow layers for the opaque parts of src onto ctx.
 * ctx must have the same aspect as src. Mctx is M (min frame side) in ctx pixels.
 * Layer fields: dy, blur, a plus optional dx (fraction of M, positive = right) and
 * scale (about the canvas centre moved by origin, which is the frame centre in export and the
 * centre of the device's slot in the preview).
 */
export function drawShadow(ctx, src, layers, intensity, Mctx, origin = { x: 0, y: 0 }) {
  const W = ctx.canvas.width, H = ctx.canvas.height;
  if (!layers || !layers.length || intensity <= 0) return;
  const mode = detectShadowMode();
  if (mode === 'offset') {
    const OFF = 2 * W;
    for (const L of layers) {
      const s = L.scale || 1;
      const dw = W * s, dh = H * s;
      ctx.save();
      ctx.shadowColor = `rgba(10,12,20,${Math.min(1, L.a * intensity)})`;
      ctx.shadowBlur = L.blur * Mctx;
      ctx.shadowOffsetX = OFF + (L.dx || 0) * Mctx;
      ctx.shadowOffsetY = L.dy * Mctx;
      ctx.drawImage(src, -OFF + (W - dw) / 2 - origin.x * (s - 1), (H - dh) / 2 - origin.y * (s - 1), dw, dh);
      ctx.restore();
    }
    return;
  }
  // Fallback: draw image with shadow, then cut the image copy out again (no scale here: the cut-out
  // must match the device silhouette exactly).
  if (!fbCanvas) fbCanvas = document.createElement('canvas');
  if (fbCanvas.width !== W || fbCanvas.height !== H) { fbCanvas.width = W; fbCanvas.height = H; }
  const t = fbCanvas.getContext('2d');
  t.clearRect(0, 0, W, H);
  t.drawImage(src, 0, 0, W, H);
  for (const L of layers) {
    ctx.save();
    ctx.shadowColor = `rgba(10,12,20,${Math.min(1, L.a * intensity)})`;
    ctx.shadowBlur = L.blur * Mctx;
    ctx.shadowOffsetX = (L.dx || 0) * Mctx;
    ctx.shadowOffsetY = L.dy * Mctx;
    ctx.drawImage(fbCanvas, 0, 0);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(fbCanvas, 0, 0);
    ctx.restore();
  }
}

/**
 * Frame padding (fractions of M) that keeps a drop shadow inside the frame. The canvas shadow is a
 * Gaussian with sigma = blur / 2, so each layer reaches 2.9 sigma (1.45 * blur) past the silhouette
 * before its alpha rounds to 0 at strength 150%, displaced by its offset (dy, dx) and grown by its
 * scale. The shadow may use the view's minimum padding, so only what exceeds `padding` is returned,
 * as extra padding per side.
 */
export function shadowAllowance(layers, on = true, padding = 0) {
  const pad = { top: 0, right: 0, bottom: 0, left: 0 };
  if (!on || !layers || !layers.length) return pad;
  for (const L of layers) {
    const reach = 1.45 * L.blur + ((L.scale || 1) - 1) * 0.7;
    const dx = L.dx || 0, dy = L.dy || 0;
    pad.bottom = Math.max(pad.bottom, reach + dy);
    pad.top = Math.max(pad.top, reach - dy);
    pad.right = Math.max(pad.right, reach + dx);
    pad.left = Math.max(pad.left, reach - dx);
  }
  for (const k in pad) pad[k] = Math.max(0, pad[k] - padding);
  return pad;
}

export const CAPTION = { size: 0.07, lineHeight: 1.2, gap: 0.5, maxLines: 3, maxLength: 80 };
const CAPTION_MEASURE_PX = 100;
const ELLIPSIS = '\u2026';
let captionMeasure = null;
let captionFontStack = '';
const captionWidths = new Map();

function captionFont(px) {
  if (!captionFontStack) captionFontStack = getComputedStyle(document.documentElement).getPropertyValue('--font').trim() || 'sans-serif';
  return `600 ${px}px ${captionFontStack}`;
}

function captionWidth(s) {
  let w = captionWidths.get(s);
  if (w !== undefined) return w;
  if (!captionMeasure) {
    captionMeasure = document.createElement('canvas').getContext('2d');
    captionMeasure.font = captionFont(CAPTION_MEASURE_PX);
  }
  if (captionWidths.size > 2000) captionWidths.clear();
  w = captionMeasure.measureText(s).width;
  captionWidths.set(s, w);
  return w;
}

function splitWord(word, max) {
  const parts = [];
  let rest = Array.from(word);
  while (rest.length && captionWidth(rest.join('')) > max) {
    let k = 1;
    while (k < rest.length && captionWidth(rest.slice(0, k + 1).join('')) <= max) k++;
    parts.push(rest.slice(0, k).join(''));
    rest = rest.slice(k);
  }
  if (rest.length) parts.push(rest.join(''));
  return parts;
}

function withEllipsis(line, max) {
  const words = line.split(' ');
  while (words.length > 1 && captionWidth(words.join(' ') + ELLIPSIS) > max) words.pop();
  let chars = Array.from(words.join(' '));
  while (chars.length && captionWidth(chars.join('').trimEnd() + ELLIPSIS) > max) chars.pop();
  return chars.join('').trimEnd() + ELLIPSIS;
}

function balancedLines(words, count) {
  const join = (a, b) => words.slice(a, b).join(' ');
  let best = null;
  const search = (start, left, lines, widest) => {
    if (best && widest >= best.widest) return;
    if (left === 1) {
      const last = join(start, words.length);
      const w = Math.max(widest, captionWidth(last));
      if (!best || w < best.widest) best = { widest: w, lines: [...lines, last] };
      return;
    }
    for (let end = start + 1; end <= words.length - left + 1; end++) {
      const line = join(start, end);
      search(end, left - 1, [...lines, line], Math.max(widest, captionWidth(line)));
    }
  };
  search(0, count, [], 0);
  return best.lines;
}

export function captionLines(text, aspect, padding) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const M = Math.min(aspect, 1);
  const max = ((aspect - 2 * padding * M) / (CAPTION.size * M)) * CAPTION_MEASURE_PX;
  const lines = [];
  let line = '';
  let split = false;
  for (const word of words) {
    const joined = line ? `${line} ${word}` : word;
    if (captionWidth(joined) <= max) { line = joined; continue; }
    if (line) lines.push(line);
    const parts = splitWord(word, max);
    split = split || parts.length > 1;
    line = parts.pop();
    lines.push(...parts);
    if (lines.length > CAPTION.maxLines) break;
  }
  lines.push(line);
  if (lines.length <= CAPTION.maxLines) return lines.length > 1 && !split ? balancedLines(words, lines.length) : lines;
  const kept = lines.slice(0, CAPTION.maxLines);
  kept[CAPTION.maxLines - 1] = withEllipsis(kept[CAPTION.maxLines - 1], max);
  return kept;
}

export function captionSpaceFor(lines) {
  return lines.length ? (lines.length * CAPTION.lineHeight + CAPTION.gap) * CAPTION.size : 0;
}

export function drawCaption(ctx, lines, color, x, y, fw, fh, padding, space = captionSpaceFor(lines)) {
  if (!lines.length) return;
  const M = Math.min(fw, fh);
  const size = CAPTION.size * M;
  ctx.save();
  if (space < captionSpaceFor(lines)) {
    ctx.beginPath();
    ctx.rect(x, y, fw, Math.max(0, (padding + space - CAPTION.gap * CAPTION.size) * M));
    ctx.clip();
  }
  ctx.translate(x + fw / 2, y + padding * M);
  ctx.scale(size / CAPTION_MEASURE_PX, size / CAPTION_MEASURE_PX);
  ctx.font = captionFont(CAPTION_MEASURE_PX);
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => ctx.fillText(line, 0, (i + 0.5) * CAPTION.lineHeight * CAPTION_MEASURE_PX));
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Framing maths
// ---------------------------------------------------------------------------
function basis(azDeg, elDeg) {
  const az = azDeg * D2R, el = elDeg * D2R;
  const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const forward = dir.clone().negate();
  const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  return { dir, forward, right, up };
}

/**
 * Fit points into a frame. Returns camera placement plus the projected bounds in tangent units.
 * padding: minimum padding as a fraction of M = min(fw, fh) on every side.
 * extra: optional { top, right, bottom, left } added to padding per side (fractions of M), used to
 * leave room for a drop shadow. The content is centred in the padded rect, so with asymmetric
 * padding the camera is shifted sideways (keeping its direction) instead of re-aiming.
 */
export function fitPoints(points, { az, el, fov, fw, fh, padding, extra }) {
  const { forward, right, up } = basis(az, el);
  const tanH = Math.tan((fov * D2R) / 2);
  const M = Math.min(fw, fh);
  const e = extra || {};
  const pl = (padding + (e.left || 0)) * M, pr = (padding + (e.right || 0)) * M;
  const pt = (padding + (e.top || 0)) * M, pb = (padding + (e.bottom || 0)) * M;
  const TX = tanH * (fw / fh), TY = tanH;
  const x0 = -TX + (2 * TX * pl) / fw, x1 = TX - (2 * TX * pr) / fw;
  const y0 = -TY + (2 * TY * pb) / fh, y1 = TY - (2 * TY * pt) / fh;
  const tx = Math.max(0.05 * TX, (x1 - x0) / 2), ty = Math.max(0.05 * TY, (y1 - y0) / 2);
  const ox = Math.abs(x1 - x0) / 2 > 0.05 * TX ? (x0 + x1) / 2 : 0;
  const oy = Math.abs(y1 - y0) / 2 > 0.05 * TY ? (y0 + y1) / 2 : 0;

  const box = new THREE.Box3().setFromPoints(points);
  const T = box.getCenter(new THREE.Vector3());
  const q = new THREE.Vector3();
  const n = points.length;
  const A = new Float64Array(n), B = new Float64Array(n), Cc = new Float64Array(n);

  const measure = () => {
    for (let i = 0; i < n; i++) {
      q.subVectors(points[i], T);
      A[i] = q.dot(right); B[i] = q.dot(up); Cc[i] = q.dot(forward);
    }
    let d = -Infinity;
    for (let i = 0; i < n; i++) d = Math.max(d, Math.max(Math.abs(A[i]) / tx, Math.abs(B[i]) / ty) - Cc[i]);
    return d;
  };
  const project = (d) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const z = Math.max(1e-6, d + Cc[i]);
      const x = A[i] / z, y = B[i] / z;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    return { minX, maxX, minY, maxY };
  };

  let d = 1;
  for (let it = 0; it < 4; it++) {
    d = measure();
    const r = project(d);
    const cx = (r.minX + r.maxX) / 2, cy = (r.minY + r.maxY) / 2;
    T.addScaledVector(right, cx * d).addScaledVector(up, cy * d);
  }
  d = measure();
  const rect = project(d);

  let R = 0;
  for (let i = 0; i < n; i++) R = Math.max(R, points[i].distanceTo(T));
  // Look-at point: content centre moved so the content lands at (ox, oy) in the frame.
  const target = T.clone().addScaledVector(right, -ox * d).addScaledVector(up, -oy * d);
  const position = target.clone().addScaledVector(forward, -d);
  return {
    target, d, position, forward, right, up, rect, tanH,
    near: Math.max(1, d - 1.3 * R - Math.hypot(ox, oy) * d), far: d + 1.3 * R + Math.hypot(ox, oy) * d
  };
}

// ---------------------------------------------------------------------------
// Ground shadow texture
// ---------------------------------------------------------------------------
// Complementary error function (Abramowitz-Stegun 7.1.26, |err| < 1.5e-7).
function erfc(x) {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * z);
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-z * z);
  return x >= 0 ? y : 2 - y;
}

/**
 * Ground shadow for the laptop, built analytically in millimetres on planes of
 * (width / 0.6) x (depth / 0.6). Two layers with different jobs:
 * contact: tight and dark, hugging the footprint so the base visibly sits on the surface;
 * ambient: wide, light occlusion, shifted away from the key light so it is not symmetric.
 * A window takes both to exactly 0 before the frame edge.
 */
const GROUND = {
  contact: { grow: 1.5, sigma: 2.6, a: 0.95 },
  ambient: { grow: 0, sigma: 17, a: 0.42 },
  fadeFrom: 16, fadeTo: 32,     // mm beyond the footprint
  opacity: 0.72                  // material opacity at strength 100%
};

function makeGroundTexture(gs, term) {
  const PW = gs.width / 0.6, PD = gs.depth / 0.6;
  const SX = 512, SZ = Math.round((512 * PD) / PW);
  const mmPerPx = PW / SX;
  const c = document.createElement('canvas');
  c.width = SX; c.height = SZ;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(SX, SZ);
  const hw = gs.width / 2, hd = gs.depth / 2, r = Math.min(gs.radius, hw, hd);
  const { fadeFrom, fadeTo } = GROUND;
  const L = GROUND[term];
  const edge = (sd) => L.a * 0.5 * erfc((sd - L.grow) / (L.sigma * Math.SQRT2));
  for (let j = 0; j < SZ; j++) {
    const z = (j + 0.5) * mmPerPx - PD / 2;
    for (let i = 0; i < SX; i++) {
      const x = (i + 0.5) * mmPerPx - PW / 2;
      // signed distance to the rounded-rect footprint
      const qx = Math.abs(x) - (hw - r), qz = Math.abs(z) - (hd - r);
      const sd = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
      let a = edge(sd);
      if (sd > fadeFrom) {
        const t = Math.min(1, (sd - fadeFrom) / (fadeTo - fadeFrom));
        a *= 1 - t * t * (3 - 2 * t);
      }
      const k = (j * SX + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
      img.data[k + 3] = Math.round(255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------------------------------------------------------------------------
// Studio environment (STUDIO in views.js), rotated with the camera azimuth every render
// ---------------------------------------------------------------------------
function buildStudio() {
  const scene = new THREE.Scene();
  const S = STUDIO;
  const shellGeo = new THREE.SphereGeometry(20, 48, 32);
  const pos = shellGeo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = pos.getY(i) / 20; // sin(elevation)
    const v = s >= 0 ? S.shell.horizon + (S.shell.top - S.shell.horizon) * Math.sqrt(s)
      : S.shell.horizon + (S.shell.bottom - S.shell.horizon) * Math.sqrt(-s);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v;
  }
  shellGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  scene.add(new THREE.Mesh(shellGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  for (const c of S.cards) {
    const g = new THREE.PlaneGeometry(c.w, c.h, 1, 8);
    const p = g.attributes.position;
    const cc = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i) / c.h + 0.5; // 0 bottom .. 1 top
      const v = c.I * (c.grad[0] + (c.grad[1] - c.grad[0]) * t);
      cc[i * 3] = cc[i * 3 + 1] = cc[i * 3 + 2] = v;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const az = c.az * D2R, el = c.el * D2R;
    m.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(c.dist);
    m.lookAt(0, 0, 0);
    scene.add(m);
  }
  return scene;
}

// ---------------------------------------------------------------------------
// Stage
// ---------------------------------------------------------------------------
export class Stage {
  constructor({ stageEl, glCanvas, shadowCanvas, captionCanvas, underCanvas, overCanvas, bgEl, outlineEl, onFree, onOrbitEnd, onContextLost }) {
    this.stageEl = stageEl;
    this.glCanvas = glCanvas;
    this.shadowCanvas = shadowCanvas;
    this.captionCanvas = captionCanvas;
    this.neighbourCanvases = [{ canvas: underCanvas, over: false }, { canvas: overCanvas, over: true }].filter((layer) => layer.canvas);
    this.neighbours = [];
    this._neighbourKey = '';
    this.bgEl = bgEl;
    this.outlineEl = outlineEl;
    this.onFree = onFree || (() => {});
    this.onOrbitEnd = onOrbitEnd || (() => {});
    this.onContextLost = onContextLost || (() => {});
    this.frameCount = 0;
    this.slot = { x: 0, y: 0 };
    this._waiters = [];
    this._raf = 0;
    this.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const renderer = new THREE.WebGLRenderer({
      canvas: glCanvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer = renderer;
    this.gl = renderer.getContext();

    const scene = new THREE.Scene();
    this.scene = scene;
    this._buildEnvironment();

    this.rollGroup = new THREE.Group();
    this.poseGroup = new THREE.Group();
    this.orientGroup = new THREE.Group();
    this.rollGroup.add(this.poseGroup);
    this.poseGroup.add(this.orientGroup);
    scene.add(this.rollGroup);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    this.rimLight = new THREE.DirectionalLight(0xffffff, 0.7);
    scene.add(this.keyLight, this.keyLight.target, this.rimLight, this.rimLight.target);

    this.camera = new THREE.PerspectiveCamera(22, 1, 1, 10000);
    scene.add(this.camera);

    // Orbit proxy
    this.proxy = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
    this.proxy.position.set(0, 0, 1);
    this.controls = new OrbitControls(this.proxy, glCanvas);
    Object.assign(this.controls, {
      enableZoom: false, enablePan: false, enableDamping: true, dampingFactor: 0.08, rotateSpeed: 0.7
    });
    this.dragging = false;
    this.controls.addEventListener('start', () => {
      this.dragging = true;
      this._orbitSettlePending = false;
      this._orbitReported = null;
      this.free = true;
      if (this.tween) { this.tween = null; this._writeProxy(); }
      this.onFree();
      this.invalidate();
    });
    this.controls.addEventListener('end', () => {
      this.dragging = false;
      // Reported once the damping tail is nearly still (< 0.05 deg per frame) or 250 ms after release.
      this._orbitSettlePending = true;
      this._orbitEndAt = performance.now();
      this.invalidate();
    });
    this.controls.addEventListener('change', () => this.invalidate());

    this.params = { az: 0, el: 0, roll: 0, rx: 0, fov: 22, orientAngle: 0, frameAspect: 1, padding: 0.1, captionSpace: 0 };
    this.caption = { text: '', color: '#1B1C1E' };
    this.free = false;
    this.tween = null;
    this.viewSet = 'slab';
    this.shadow = { on: true, intensity: 1, layers: SHADOWS.soft, ground: 1, kind: 'drop' };

    this.device = null;
    this.groundMesh = null;

    this.size = { w: 1, h: 1 };
    this._shadowCtx = shadowCanvas.getContext('2d');
    this._shadowSmall = document.createElement('canvas');
    this._captionCtx = captionCanvas.getContext('2d');
    this._captionKey = '';

    glCanvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      this._flushWaiters();
      this.onContextLost();
    });
    glCanvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this._buildEnvironment();
      this.scene.traverse((o) => {
        const m = o.material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((mm) => { if (mm.map) mm.map.needsUpdate = true; mm.needsUpdate = true; });
      });
      this.invalidate();
    });

    if (/[?&]debug\b/.test(location.search)) window.__stage = this; // test/r tooling
    this._ro = new ResizeObserver(() => this.resize(true));
    this._ro.observe(stageEl);
    this._watchPixelRatio();
    this.resize(false);
  }

  _flushWaiters() {
    const w = this._waiters; this._waiters = [];
    w.forEach((r) => r());
  }

  /** Re-read devicePixelRatio when the window moves to another display or the page is zoomed. */
  _watchPixelRatio() {
    if (!window.matchMedia) return;
    const dpr = window.devicePixelRatio || 1;
    const mq = window.matchMedia(`(resolution: ${dpr}dppx)`);
    const onChange = () => { this.resize(true); this._watchPixelRatio(); };
    if (mq.addEventListener) mq.addEventListener('change', onChange, { once: true });
  }

  _buildEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const studio = buildStudio();
    if (this.scene.environment) this.scene.environment.dispose();
    this.scene.environment = pmrem.fromScene(studio, 0.02, 0.1, 100).texture;
    this.scene.environmentIntensity = STUDIO.intensity;
    studio.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    pmrem.dispose();
  }

  /**
   * sync: render in this task (ResizeObserver callbacks run after rAF callbacks and before paint,
   * so waiting for the next rAF would show one cleared canvas while a host panel is dragged).
   */
  resize(sync = false) {
    const r = this.stageEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (w === this.size.w && h === this.size.h && pr === this.renderer.getPixelRatio()) return;
    this.size = { w, h };
    if (pr !== this.renderer.getPixelRatio()) this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.shadowCanvas.width = Math.max(1, Math.round(w * pr * 0.5));
    this.shadowCanvas.height = Math.max(1, Math.round(h * pr * 0.5));
    this._shadowSmall.width = Math.max(1, Math.round(w * pr * 0.25));
    this._shadowSmall.height = Math.max(1, Math.round(h * pr * 0.25));
    this.captionCanvas.width = Math.max(1, Math.round(w * pr));
    this.captionCanvas.height = Math.max(1, Math.round(h * pr));
    this._captionKey = '';
    if (sync && !this.lost) {
      if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
      this._frame(performance.now());
    } else {
      this.invalidate();
    }
  }

  // ---- device ------------------------------------------------------------
  setDevice(inst, meta) {
    if (this.device) {
      this.orientGroup.remove(this.device.group);
      this.device.dispose();
    }
    if (this.groundMesh) {
      this.orientGroup.remove(this.groundMesh);
      this.groundMesh.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose(); o.material.map.dispose(); o.material.dispose();
      });
      this.groundMesh = null;
    }
    this.device = inst;
    this.meta = meta;
    this.viewSet = meta.viewSet;
    this.orientGroup.add(inst.group);
    const gs = inst.groundShadow;
    if (gs) {
      const group = new THREE.Group();
      group.position.set(0, gs.y - 0.3, gs.z);
      group.renderOrder = -1;
      for (const term of ['ambient', 'contact']) {
        const geo = new THREE.PlaneGeometry(gs.width / 0.6, gs.depth / 0.6);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          map: makeGroundTexture(gs, term), transparent: true, opacity: GROUND.opacity,
          depthWrite: false, toneMapped: false, color: 0x0a0c14
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'ground-' + term;
        mesh.renderOrder = term === 'ambient' ? -2 : -1;
        group.add(mesh);  // the ambient layer is shifted away from the key light in _placeCamera
      }
      this.groundMesh = group;
      this.orientGroup.add(group);
    }
    const lim = ORBIT_LIMITS[this.viewSet] || ORBIT_LIMITS.slab;
    this.controls.minPolarAngle = (90 - lim.max) * D2R;
    this.controls.maxPolarAngle = (90 - lim.min) * D2R;
    this._applyShadowVisibility();
    this.invalidate();
  }

  setShadow({ on, intensity, layers, ground, kind }) {
    Object.assign(this.shadow, { on, intensity, layers, ground, kind });
    this._applyShadowVisibility();
    this.invalidate();
  }

  _applyShadowVisibility() {
    if (this.groundMesh) {
      this.groundMesh.visible = !!this.shadow.on && this.shadow.intensity > 0;
      const op = Math.min(1, GROUND.opacity * this.shadow.intensity * (this.shadow.ground || 1));
      this.groundMesh.children.forEach((m) => { m.material.opacity = op; });
    }
  }

  // ---- view params & tween -----------------------------------------------
  /** target: full params object. */
  /**
   * options.tweenKeys: keys to animate; the others jump at once.
   * options.keepOrbit: leave az/el alone (free orbit keeps its live angles and damping).
   */
  setTarget(target, { animate = true, free = false, tweenKeys = TWEEN_KEYS, keepOrbit = false } = {}) {
    this.free = free;
    const to = { ...this.params, ...target };
    if (keepOrbit) { to.az = this.params.az; to.el = this.params.el; }
    to.az = wrapDeg(to.az);
    if (!animate || this.reducedMotion) {
      this.tween = null;
      this.params = to;
      if (!keepOrbit) this._writeProxy();
      this.invalidate();
      return;
    }
    const diff = (k) => (k === 'az' ? Math.abs(wrapDeg(to.az - this.params.az)) : Math.abs(to[k] - this.params[k])) > 1e-6;
    const keys = tweenKeys.filter((k) => !(keepOrbit && (k === 'az' || k === 'el')) && diff(k));
    for (const k of TWEEN_KEYS) if (!keys.includes(k)) this.params[k] = to[k];
    if (!keepOrbit) this._writeProxy();
    if (!keys.length) { this.tween = null; this.invalidate(); return; }
    const from = {}, dst = {};
    for (const k of keys) { from[k] = this.params[k]; dst[k] = to[k]; }
    if (keys.includes('az')) dst.az = from.az + wrapDeg(to.az - from.az);
    this.tween = { keys, from, to: dst, start: performance.now(), dur: 600 };
    this.invalidate();
  }

  /** Params the scene will settle on (tween target or current). */
  targetParams() {
    const p = { ...this.params, ...(this.tween ? this.tween.to : {}) };
    p.az = wrapDeg(p.az);
    return p;
  }

  get orbitTweening() {
    return !!(this.tween && (this.tween.keys.includes('az') || this.tween.keys.includes('el')));
  }

  _writeProxy() {
    const { az, el } = this.params;
    const b = basis(az, el);
    this.proxy.position.copy(b.dir);
    this.proxy.lookAt(0, 0, 0);
    if (this.controls._sphericalDelta) this.controls._sphericalDelta.set(0, 0, 0);
  }

  _readProxy() {
    const p = this.proxy.position;
    const len = p.length() || 1;
    this.params.az = Math.atan2(p.x, p.z) / D2R;
    this.params.el = Math.asin(THREE.MathUtils.clamp(p.y / len, -1, 1)) / D2R;
  }

  _advanceTween(now) {
    const tw = this.tween;
    const t = Math.min(1, (now - tw.start) / tw.dur);
    const k = easeInOutCubic(t);
    for (const key of tw.keys) this.params[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k;
    if (t >= 1) {
      this.params.az = wrapDeg(this.params.az);
      this.tween = null;
    }
    if (tw.keys.includes('az') || tw.keys.includes('el')) this._writeProxy();
    return !!this.tween;
  }

  // ---- geometry helpers ---------------------------------------------------
  _poseMatrix(p) {
    const m = new THREE.Matrix4().makeRotationZ(p.roll * D2R);
    m.multiply(new THREE.Matrix4().makeRotationX(p.rx * D2R));
    m.multiply(new THREE.Matrix4().makeRotationZ(p.orientAngle * D2R));
    return m;
  }

  /**
   * Local framing points. For slab devices the 8 bounding-box corners overshoot the rounded
   * silhouette in oblique views, so the corners are replaced by arcs using the body radius
   * from DEVICES metadata (contract data only). Other devices use framePoints as given.
   */
  _hullPoints() {
    const inst = this.device, meta = this.meta;
    if (this._hullFor === inst) return this._hull;
    let pts = inst.framePoints;
    const r0 = meta && meta.body && (Array.isArray(meta.body.radius) ? Math.max(...meta.body.radius) : meta.body.radius);
    if (meta && meta.viewSet === 'slab' && r0 > 0 && pts.length) {
      const box = new THREE.Box3().setFromPoints(pts);
      const hw = Math.max(Math.abs(box.min.x), box.max.x), hh = Math.max(Math.abs(box.min.y), box.max.y);
      const r = Math.min(r0, hw, hh);
      const out = [];
      const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
      for (const z of [box.min.z, box.max.z]) {
        corners.forEach(([sx, sy], i) => {
          const cx = sx * (hw - r), cy = sy * (hh - r);
          const a0 = (i * Math.PI) / 2;
          for (let k = 0; k <= 6; k++) {
            const a = a0 + (k / 6) * (Math.PI / 2);
            out.push(new THREE.Vector3(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z));
          }
        });
      }
      pts = out;
    }
    this._hullFor = inst;
    this._hull = pts;
    return pts;
  }

  /** World-space framing points for params p (device local points through the pose). */
  worldPoints(p) {
    if (!this.device) return [new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)];
    const m = this._poseMatrix(p);
    const g = this.device.group;
    g.updateMatrix();
    const local = new THREE.Matrix4().copy(g.matrix);
    const full = m.clone().multiply(local);
    const pts = this._hullPoints().map((v) => v.clone().applyMatrix4(full));
    if (this.groundMesh && this.groundMesh.visible) {
      // Frame on device points; the shadow only gets a small fixed allowance (footprint + 5%).
      // Its texture fades to zero within the padding beyond that (GROUND.fadeTo).
      const gs = this.device.groundShadow;
      const hw = (gs.width / 2) * GROUND_FRAME_GROW, hd = (gs.depth / 2) * GROUND_FRAME_GROW;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        pts.push(new THREE.Vector3(sx * hw, gs.y - 0.3, gs.z + sz * hd).applyMatrix4(m));
      }
    }
    return pts;
  }

  /** Per-side padding added for the active drop shadow and the caption (fractions of M). */
  _fitExtra(padding, captionSpace) {
    const sh = this.shadow;
    const e = shadowAllowance(sh.layers, !!(sh.on && sh.kind === 'drop' && sh.layers && sh.intensity > 0), padding);
    if (captionSpace) e.top += captionSpace;
    return e;
  }

  setSlot(x, y) {
    if (x === this.slot.x && y === this.slot.y) return;
    this.slot = { x, y };
    this.invalidate();
  }

  setNeighbours(list) {
    if (!list.length && !this.neighbours.length) return;
    this.neighbours = list;
    this._neighbourKey = '';
    this.invalidate();
  }

  _drawNeighbours(fr, moving) {
    const hide = moving || this.dragging;
    const pr = this.renderer.getPixelRatio();
    const W = this.neighbours.length ? Math.round(this.size.w * pr) : 1;
    const H = this.neighbours.length ? Math.round(this.size.h * pr) : 1;
    const key = [W, H, fr.x, fr.y, fr.w, fr.h].join('|');
    const redraw = key !== this._neighbourKey;
    this._neighbourKey = key;
    for (const { canvas, over } of this.neighbourCanvases) {
      canvas.style.opacity = hide ? '0' : '';
      if (!redraw) continue;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, W, H);
      for (const n of this.neighbours) {
        if (n.over !== over) continue;
        ctx.drawImage(n.canvas, Math.round((fr.x + n.x * fr.w) * pr), Math.round((fr.y + n.y * fr.h) * pr), Math.round(fr.w * pr), Math.round(fr.h * pr));
      }
    }
  }

  _slotOffset(fr) {
    const pr = this.renderer.getPixelRatio();
    return { x: Math.round(this.slot.x * fr.w * pr) / pr, y: Math.round(this.slot.y * fr.h * pr) / pr };
  }

  setCaption({ text, color }) {
    if (text === this.caption.text && color === this.caption.color) return;
    this.caption = { text, color };
    this.invalidate();
  }

  captionLines(aspect, padding) {
    return captionLines(this.caption.text, aspect, padding);
  }

  captionSpace(aspect, padding) {
    return captionSpaceFor(this.captionLines(aspect, padding));
  }

  /** Auto (tight) aspect for params p. */
  computeAutoAspect(p) {
    let A = this._autoAspect(p, 0);
    let space = this.captionSpace(A, p.padding);
    for (let i = 0; space && i < CAPTION.maxLines; i++) {
      A = this._autoAspect(p, space);
      const next = this.captionSpace(A, p.padding);
      if (next <= space) break;
      space = next;
    }
    return A;
  }

  _autoAspect(p, captionSpace) {
    const pts = this.worldPoints(p);
    const pad = p.padding;
    const e = this._fitExtra(pad, captionSpace);
    const sx = 2 * pad + e.left + e.right, sy = 2 * pad + e.top + e.bottom;
    let A = 1;
    for (let i = 0; i < 2; i++) {
      const fit = fitPoints(pts, { az: p.az, el: p.el, fov: p.fov, fw: A, fh: 1, padding: pad, extra: e });
      const pxPerTan = 1 / (2 * fit.tanH);
      const bw = (fit.rect.maxX - fit.rect.minX) * pxPerTan;
      const bh = (fit.rect.maxY - fit.rect.minY) * pxPerTan;
      // Frame (fw, fh) with padding in units of M = min(fw, fh).
      let fw = bw / Math.max(0.05, 1 - sx), fh = bh + sy * fw;
      if (fw > fh) { fh = bh / Math.max(0.05, 1 - sy); fw = bw + sx * fh; }
      A = THREE.MathUtils.clamp(fw / fh, 0.45, 2.4);
    }
    return A;
  }

  // ---- frame rect -----------------------------------------------------------
  frameRect(aspect = this.params.frameAspect) {
    const { w, h } = this.size;
    const aw = Math.max(1, w - 2 * STAGE_MARGIN), ah = Math.max(1, h - 2 * STAGE_MARGIN);
    let fw = aw, fh = aw / aspect;
    if (fh > ah) { fh = ah; fw = ah * aspect; }
    return { x: (w - fw) / 2, y: (h - fh) / 2, w: fw, h: fh };
  }

  _updateFrameDom(fr) {
    const { w, h } = this.size;
    const inset = `inset(${fr.y.toFixed(2)}px ${(w - fr.x - fr.w).toFixed(2)}px ${(h - fr.y - fr.h).toFixed(2)}px ${fr.x.toFixed(2)}px)`;
    this.glCanvas.style.clipPath = inset;
    this.shadowCanvas.style.clipPath = inset;
    for (const { canvas } of this.neighbourCanvases) canvas.style.clipPath = inset;
    for (const el of [this.bgEl, this.outlineEl]) {
      if (!el) continue;
      el.style.left = fr.x + 'px';
      el.style.top = fr.y + 'px';
      el.style.width = fr.w + 'px';
      el.style.height = fr.h + 'px';
    }
  }

  // ---- placing the camera ---------------------------------------------------
  _applyPose(p) {
    this.rollGroup.rotation.z = p.roll * D2R;
    this.poseGroup.rotation.x = p.rx * D2R;
    this.orientGroup.rotation.z = p.orientAngle * D2R;
    this.scene.updateMatrixWorld(true);
  }

  _placeCamera(p, fw, fh, aspect, fovRender) {
    const pts = this.worldPoints(p);
    const fit = fitPoints(pts, { az: p.az, el: p.el, fov: p.fov, fw, fh, padding: p.padding, extra: this._fitExtra(p.padding, p.captionSpace) });
    // The studio turns with the camera so its strips always land on the visible edges.
    this.scene.environmentRotation.set(0, p.az * D2R, 0);
    if (this.groundMesh) {
      const rx = fit.right.x, rz = fit.right.z, rl = Math.hypot(rx, rz) || 1;
      this.groundMesh.children[0].position.set((rx / rl) * GROUND_SHIFT_MM, 0, (rz / rl) * GROUND_SHIFT_MM);
    }
    const cam = this.camera;
    cam.position.copy(fit.position);
    cam.up.set(0, 1, 0);
    cam.lookAt(fit.target);
    cam.aspect = aspect;
    cam.fov = fovRender;
    cam.near = fit.near;
    cam.far = fit.far;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    const d = fit.d;
    this.keyLight.position.copy(fit.position).addScaledVector(fit.right, -0.55 * d).addScaledVector(fit.up, 0.85 * d);
    this.keyLight.target.position.copy(fit.target);
    this.rimLight.position.copy(fit.target)
      .addScaledVector(fit.forward, 0.8 * d).addScaledVector(fit.right, 0.9 * d).addScaledVector(fit.up, 0.4 * d);
    this.rimLight.target.position.copy(fit.target);
    this.keyLight.updateMatrixWorld(); this.keyLight.target.updateMatrixWorld();
    this.rimLight.updateMatrixWorld(); this.rimLight.target.updateMatrixWorld();
    return fit;
  }

  // ---- render loop ----------------------------------------------------------
  invalidate() {
    if (this._raf) return;
    this._raf = requestAnimationFrame((t) => this._frame(t));
  }

  /** Resolves after the next rendered frame. */
  nextFrame() {
    return new Promise((res) => { this._waiters.push(res); this.invalidate(); });
  }

  _frame(now) {
    this._raf = 0;
    if (this.lost) { this._flushWaiters(); return; }
    let moving = false;
    const orbitTween = this.orbitTweening;
    if (this.tween) moving = this._advanceTween(performance.now());
    if (!orbitTween) {
      const before = this.proxy.position.clone();
      const changed = this.controls.update();
      if (this.free) this._readProxy();
      moving = moving || changed || this.dragging;
      if (!this.dragging && (this._orbitSettlePending || this._orbitReported)) {
        const a = before.angleTo(this.proxy.position) / D2R;
        const still = !changed || a < 0.05;
        if (this._orbitSettlePending && (still || performance.now() - this._orbitEndAt >= 250)) {
          // First report: as soon as the tail is nearly still, or 250 ms after release.
          this._orbitSettlePending = false;
          this._orbitReported = still ? null : this.proxy.position.clone();
          setTimeout(() => this.onOrbitEnd(), 0);
        } else if (this._orbitReported && still) {
          // A fast flick can keep turning after the 250 ms report: re-frame once it settles.
          const moved = this._orbitReported.angleTo(this.proxy.position) / D2R;
          this._orbitReported = null;
          if (moved > 0.5) setTimeout(() => this.onOrbitEnd(), 0);
        }
      }
    }
    this._render(moving);
    this.frameCount++;
    this._flushWaiters();
    // Keep going while animating (including the damping tail); the first still frame
    // re-renders the shadow at full quality.
    if (moving) this.invalidate();
  }

  _render(moving) {
    const p = this.params;
    this._applyPose(p);
    const fr = this.frameRect(p.frameAspect);
    this._updateFrameDom(fr);
    this._drawCaptionLayer(fr, p);
    this._drawNeighbours(fr, moving);
    const { w, h } = this.size;
    const fovRender = (2 * Math.atan(Math.tan((p.fov * D2R) / 2) * (h / fr.h))) / D2R;
    this._placeCamera(p, fr.w, fr.h, w / h, fovRender);
    const offset = this._slotOffset(fr);
    if (offset.x || offset.y) this.camera.setViewOffset(w, h, -offset.x, -offset.y, w, h);
    else this.camera.clearViewOffset();
    this.renderer.render(this.scene, this.camera);

    // Shadow layer, in the same task as render
    const sctx = this._shadowCtx;
    sctx.clearRect(0, 0, this.shadowCanvas.width, this.shadowCanvas.height);
    const sh = this.shadow;
    if (sh.on && sh.kind === 'drop' && sh.layers) {
      const target = moving ? this._shadowSmall : this.shadowCanvas;
      const tctx = target === this.shadowCanvas ? sctx : target.getContext('2d');
      if (target !== this.shadowCanvas) tctx.clearRect(0, 0, target.width, target.height);
      const k = target.width / w;
      drawShadow(tctx, this.glCanvas, sh.layers, sh.intensity, Math.min(fr.w, fr.h) * k, { x: offset.x * k, y: offset.y * k });
      if (target !== this.shadowCanvas) {
        sctx.imageSmoothingEnabled = true;
        sctx.drawImage(target, 0, 0, this.shadowCanvas.width, this.shadowCanvas.height);
      }
    }
  }

  _drawCaptionLayer(fr, p) {
    const c = this.captionCanvas;
    const key = [c.width, c.height, fr.x, fr.y, fr.w, fr.h, p.frameAspect, p.padding, p.captionSpace, this.caption.text, this.caption.color].join('|');
    if (key === this._captionKey) return;
    this._captionKey = key;
    const ctx = this._captionCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const k = c.width / this.size.w;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawCaption(ctx, this.captionLines(p.frameAspect, p.padding), this.caption.color, fr.x, fr.y, fr.w, fr.h, p.padding, p.captionSpace);
  }

  // ---- export --------------------------------------------------------------
  renderExport(w, h, { onShadowSource, onTile }) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    if (w <= EXPORT.tile && h <= EXPORT.tile) {
      let done = false;
      this._exportSession(() => {
        const r = this.renderer;
        r.setSize(w, h, false);
        if (this.gl.drawingBufferWidth !== w || this.gl.drawingBufferHeight !== h) return; // clamped: tile instead
        const p = this.targetParams();
        this._applyPose(p);
        this._placeCamera(p, w, h, w / h, p.fov);
        r.render(this.scene, this.camera);
        this._checkLost();
        if (onShadowSource) onShadowSource(this.glCanvas, ...shadowSourceSize(w, h));
        onTile(this.glCanvas, 0, 0, w, h);
        done = true;
      });
      if (done) return;
    }
    this.renderExportTiled(w, h, { onShadowSource, onTile });
  }

  renderExportTiled(w, h, { onShadowSource, onTile }) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    this._exportSession(() => {
      const r = this.renderer, cam = this.camera;
      const p = this.targetParams();
      this._applyPose(p);
      if (onShadowSource) {
        let [sw, sh] = shadowSourceSize(w, h);
        r.setSize(sw, sh, false);
        const room = Math.min(1, this.gl.drawingBufferWidth / sw, this.gl.drawingBufferHeight / sh);
        if (room < 1) {
          sw = Math.max(1, Math.floor(sw * room)); sh = Math.max(1, Math.floor(sh * room));
          r.setSize(sw, sh, false);
        }
        this._placeCamera(p, sw, sh, sw / sh, p.fov);
        r.render(this.scene, cam);
        this._checkLost();
        onShadowSource(this.glCanvas, sw, sh);
      }
      let tw = Math.min(EXPORT.tile, w), th = Math.min(EXPORT.tile, h);
      r.setSize(tw, th, false);
      if (this.gl.drawingBufferWidth !== tw || this.gl.drawingBufferHeight !== th) {
        tw = Math.min(tw, this.gl.drawingBufferWidth); th = Math.min(th, this.gl.drawingBufferHeight);
        r.setSize(tw, th, false);
      }
      this._placeCamera(p, w, h, w / h, p.fov);
      for (let y = 0; y < h; y += th) {
        for (let x = 0; x < w; x += tw) {
          cam.setViewOffset(w, h, x, y, tw, th);
          r.render(this.scene, cam);
          this._checkLost();
          onTile(this.glCanvas, x, y, Math.min(tw, w - x), Math.min(th, h - y));
        }
      }
    });
  }

  _checkLost() {
    if (this.lost || this.gl.isContextLost()) throw new Error('context-lost');
  }

  _exportSession(fn) {
    const r = this.renderer;
    const prevPR = r.getPixelRatio();
    const prevSize = r.getSize(new THREE.Vector2());
    this._checkLost();
    try {
      this.camera.clearViewOffset();
      r.setPixelRatio(1);
      fn();
    } finally {
      this.camera.clearViewOffset();
      r.setPixelRatio(prevPR);
      r.setSize(prevSize.x, prevSize.y, false);
      this._applyPose(this.params);
      if (!this.lost) this.invalidate();
    }
  }

  limits() {
    const gl = this.gl;
    return {
      maxTextureSize: this.renderer.capabilities.maxTextureSize,
      maxRenderbufferSize: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)
    };
  }
}
