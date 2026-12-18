// devices.js (stream A)
// Procedural device models for the Frame mockup generator.
// Units are millimetres. Every device group is centred on the origin; slab devices
// face +Z with their top at +Y; the MacBook base lies in XZ with the lid rising along +Y.
// No external models, fonts or images. No logos or wordmarks.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { STUDIO } from './views.js';

const PI = Math.PI;
const DEG = PI / 180;

// ---------------------------------------------------------------------------
// Metadata (canonical, section 2.3)
// ---------------------------------------------------------------------------

export const DEVICES = Object.freeze({
  iphone: {
    id:'iphone', label:'iPhone', kind:'phone', viewSet:'slab', shadow:'drop',
    body:{ width:71.5, height:149.6, depth:8.25, radius:12.7 },
    screen:{ width:66.6, height:144.8, radius:10.3, px:{ w:1206, h:2622 } },
    colors:[
      { id:'natural',       label:'Natural',       swatch:'#B5AFA6' },
      { id:'silver',        label:'Silver',        swatch:'#DDDDDB' },
      { id:'black',         label:'Black',         swatch:'#2E2E30' },
      { id:'glacier',       label:'Glacier',       swatch:'#C2D5E3' },
      { id:'burgundy',      label:'Burgundy',      swatch:'#64262F' },
      { id:'cosmic-orange', label:'Cosmic Orange', swatch:'#E4732F' },
      { id:'deep-blue',     label:'Deep Blue',     swatch:'#323E57' } ],
    defaultColor:'natural', supportsLandscape:true, defaultOrientation:'portrait', defaultView:'tilt-left' },
  android: {
    id:'android', label:'Android phone', kind:'phone', viewSet:'slab', shadow:'drop',
    body:{ width:70.0, height:147.7, depth:7.8, radius:9.0 },
    screen:{ width:66.6, height:144.3, radius:7.3, px:{ w:1080, h:2340 } },
    colors:[
      { id:'graphite', label:'Graphite', swatch:'#3A3B3E' },
      { id:'silver',   label:'Silver',   swatch:'#D5D6D8' },
      { id:'sage',     label:'Sage',     swatch:'#A9B3A4' } ],
    defaultColor:'graphite', supportsLandscape:true, defaultOrientation:'portrait', defaultView:'tilt-left' },
  ipad: {
    id:'ipad', label:'iPad', kind:'tablet', viewSet:'slab', shadow:'drop',
    body:{ width:177.5, height:249.7, depth:5.3, radius:12.0 },
    screen:{ width:160.5, height:232.8, radius:3.5, px:{ w:1668, h:2420 } },
    colors:[
      { id:'space-black', label:'Space Black', swatch:'#2E2E30' },
      { id:'silver',      label:'Silver',      swatch:'#DADBDD' } ],
    defaultColor:'silver', supportsLandscape:true, defaultOrientation:'landscape', defaultView:'tilt-left' },
  'android-tablet': {
    id:'android-tablet', label:'Android tablet', kind:'tablet', viewSet:'slab', shadow:'drop',
    body:{ width:169.0, height:258.0, depth:8.1, radius:17.0 },
    screen:{ width:147.4, height:235.84, radius:6.0, px:{ w:1600, h:2560 } },
    colors:[
      { id:'hazel',     label:'Hazel',     swatch:'#8B9287' },
      { id:'porcelain', label:'Porcelain', swatch:'#E7E2D8' },
      { id:'rose',      label:'Rose',      swatch:'#E8D0CA' } ],
    defaultColor:'hazel', supportsLandscape:true, defaultOrientation:'landscape', defaultView:'tilt-left' },
  macbook: {
    id:'macbook', label:'MacBook', kind:'laptop', viewSet:'laptop', shadow:'ground',
    body:{ width:312.6, height:221.2, depth:15.5, radius:11 },          // closed footprint, for reference
    screen:{ width:302.4, height:196.4, radius:[2.6,2.6,0,0], px:{ w:3024, h:1964 } },   // radius order: tl,tr,br,bl
    colors:[
      { id:'space-black', label:'Space Black', swatch:'#2B2C2E' },
      { id:'silver',      label:'Silver',      swatch:'#D3D4D6' } ],
    defaultColor:'space-black', supportsLandscape:false, defaultOrientation:'landscape', defaultView:'front' },
  browser: {
    id:'browser', label:'Browser', kind:'browser', viewSet:'slab', shadow:'drop',
    body:{ width:320, height:213, depth:2.0, radius:3.0 },
    screen:{ width:320, height:200, radius:[0,0,3,3], px:{ w:2880, h:1800 } },
    colors:[
      { id:'light', label:'Light', swatch:'#ECECEE' },
      { id:'dark',  label:'Dark',  swatch:'#2A2A2E' } ],
    defaultColor:'light', supportsLandscape:false, defaultOrientation:'landscape', defaultView:'front' }
});

export const DEVICE_ORDER = ['iphone', 'ipad', 'macbook', 'android', 'android-tablet', 'browser'];

export const CLAY_COLORS = Object.freeze([
  { label: 'White', hex: '#F2F1EE' },
  { label: 'Stone', hex: '#CFCBC4' },
  { label: 'Charcoal', hex: '#3A3B3E' }
]);
export const DEFAULT_CLAY = '#CFCBC4';

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

// r: number or [tl, tr, br, bl]. Centred at (cx, cy). r = 0 gives a sharp corner.
function roundedRectShape(w, h, r, cx = 0, cy = 0) {
  const lim = Math.min(w, h) / 2;
  const rr = (Array.isArray(r) ? r : [r, r, r, r]).map(v => Math.max(0, Math.min(v || 0, lim)));
  const [tl, tr, br, bl] = rr;
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  const s = new THREE.Shape();
  s.moveTo(x0 + bl, y0);
  s.lineTo(x1 - br, y0);
  if (br > 0) s.absarc(x1 - br, y0 + br, br, -PI / 2, 0, false);
  s.lineTo(x1, y1 - tr);
  if (tr > 0) s.absarc(x1 - tr, y1 - tr, tr, 0, PI / 2, false);
  s.lineTo(x0 + tl, y1);
  if (tl > 0) s.absarc(x0 + tl, y1 - tl, tl, PI / 2, PI, false);
  s.lineTo(x0, y0 + bl);
  if (bl > 0) s.absarc(x0 + bl, y0 + bl, bl, PI, PI * 1.5, false);
  return s;
}

// Flat rounded rect in the XY plane facing +Z, UVs spanning 0..1 over the rect.
function rectGeometry(w, h, r, segs = 24) {
  const g = new THREE.ShapeGeometry(roundedRectShape(w, h, r), segs);
  const pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  uv.needsUpdate = true;
  return g;
}

function discGeometry(r, segs = 64) {
  return new THREE.CircleGeometry(r, segs);
}

// ExtrudeGeometry is non-indexed and gets faceted normals. Keep the caps flat and
// smooth the side walls (bevel + band) so metal edges shade like a machined chamfer.
function smoothExtrude(g) {
  const pos = g.getAttribute('position');
  const nrm = g.getAttribute('normal');
  const parts = [];
  for (const grp of g.groups) {
    const s = grp.start, n = grp.count;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos.array.slice(s * 3, (s + n) * 3), 3));
    if (grp.materialIndex === 0) {
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm.array.slice(s * 3, (s + n) * 3), 3));
      parts.push(geo);
    } else {
      const m = mergeVertices(geo, 1e-4);
      geo.dispose();
      m.computeVertexNormals();
      parts.push(m.toNonIndexed());
      m.dispose();
    }
  }
  g.dispose();
  const out = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return out;
}

// Rounded slab with final outer size exactly w x h x depth, centred on the origin.
function slabGeometry(w, h, depth, r, bevel, curveSegments = 32) {
  const rr = Array.isArray(r) ? r.map(v => Math.max(0, v - bevel)) : Math.max(0, r - bevel);
  const shape = roundedRectShape(w - 2 * bevel, h - 2 * bevel, rr);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 6, curveSegments
  });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return smoothExtrude(g);
}

// Camera lens ring: lathe profile with a rounded outer edge and a recessed glass seat.
// Built facing +Z with its base at z = 0 and top at z = h.
function lensRingGeometry(ringR, h, glassR) {
  const V = (x, y) => new THREE.Vector2(x, y);
  const b = Math.min(0.4, h * 0.35);
  const lip = (ringR - glassR);
  const pts = [V(ringR, -0.4), V(ringR, h - b)];
  for (let i = 1; i <= 6; i++) {
    const a = (i / 6) * PI / 2;
    pts.push(V(ringR - b + b * Math.cos(a), h - b + b * Math.sin(a)));
  }
  const inner = glassR + Math.min(0.25, lip * 0.3);
  pts.push(V(inner, h), V(inner, h));                       // crisp edge
  pts.push(V(glassR, h - 0.25), V(glassR, h - 0.25));       // crisp edge
  pts.push(V(glassR, h - 0.7));
  const g = new THREE.LatheGeometry(pts, 72);
  g.rotateX(PI / 2);   // lathe axis Y -> +Z
  return g;
}

// sRGB-space scale of a hex colour, returned as a linear THREE.Color.
function scaledColor(hex, k) {
  return new THREE.Color(hex).convertLinearToSRGB().multiplyScalar(k).convertSRGBToLinear();
}

function mixColor(hexA, hexB, t) {
  return new THREE.Color(hexA).lerp(new THREE.Color(hexB), t);
}

// ---------------------------------------------------------------------------
// Shared materials (always created per instance)
// ---------------------------------------------------------------------------

// Cover glass around the screen. The studio has a wide soft bounce behind the camera (stage.js); at
// full strength the border would mirror it as a grey band in angled views, so the reflectance is kept
// low enough for the tone curve's toe to hold the border black. (material.envMapIntensity has no
// effect with scene.environment in three r170, so reflectance is set with specularIntensity and
// the clearcoat amount.)
function makeBlackGlass() {
  return new THREE.MeshPhysicalMaterial({ color: '#050506', metalness: 0, roughness: 0.08,
    specularIntensity: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.04 });
}
function makeLensGlass(color = '#06070B') {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.04,
    clearcoat: 1, clearcoatRoughness: 0.02 });
}
function makePureBlack() {
  return new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false });
}
function makeBasic(color) {
  return new THREE.MeshBasicMaterial({ color, toneMapped: false });
}
// Finish colours in the tables are perceived colours. Light finishes are used as they are: the
// studio environment (stage.js) is tuned so a metal's visible side band averages close to its
// swatch. Only dark finishes are lifted in sRGB towards a mid tone, because a near-black albedo
// mirrors so little of the environment that it reads as a flat void and loses its edge on a dark
// background (NeutralToneMapping's toe also crushes anything below about 0.08 linear).
const DARK_LUMA = 0.3;
function finish(color, liftTo = 0.46, k = 0.55) {
  const c = new THREE.Color(color).convertLinearToSRGB();
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  if (l < DARK_LUMA && l > 0.001) {
    const target = l + (liftTo - l) * k;
    c.multiplyScalar(target / l);
  }
  return c.convertSRGBToLinear();
}
// Metals: the colour is the specular tint (F0). No desaturation: the tint is the swatch.
function finishMetal(color, lift = 1) {
  return finish(color, 0.5, 0.3 * lift);
}
function makeMetal(color, roughness) {
  return new THREE.MeshPhysicalMaterial({ color: finishMetal(color), metalness: 1, roughness });
}
function setMetalColor(mat, color, lift) {
  mat.color.copy(finishMetal(color, lift));
}
function makeBackGlass(color, roughness, clearcoat) {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness, clearcoat, clearcoatRoughness: 0.45 });
}

const CLAY_TONES = { shade: -0.22, accentOnLight: -0.14, accentOnDark: 0.14, inkOnLight: -0.42, inkOnDark: 0.42 };
const BLACK = new THREE.Color(0, 0, 0);
const WHITE = new THREE.Color(1, 1, 1);

function makeClay(map = null) {
  return new THREE.MeshPhysicalMaterial({ map, metalness: 0, roughness: 0.82, specularIntensity: 0.15 });
}

const CLAY_RESPONSE = [[0, 0], [32, 14], [64, 58], [96, 105], [128, 147], [160, 187], [192, 226], [224, 243], [255, 248]];

function clayAlbedo(value) {
  const seen = value * 255;
  const i = CLAY_RESPONSE.findIndex(([, rendered]) => rendered >= seen);
  if (i < 0) return 1;
  if (i === 0) return 0;
  const [a0, r0] = CLAY_RESPONSE[i - 1], [a1, r1] = CLAY_RESPONSE[i];
  return (a0 + (a1 - a0) * (seen - r0) / (r1 - r0)) / 255;
}

function clayPalette(hex) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  const light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.5;
  const tone = (t) => {
    const seen = c.clone().lerp(t < 0 ? BLACK : WHITE, Math.abs(t));
    return new THREE.Color(clayAlbedo(seen.r), clayAlbedo(seen.g), clayAlbedo(seen.b)).convertSRGBToLinear();
  };
  return {
    base: tone(0),
    shade: tone(CLAY_TONES.shade),
    accent: tone(light ? CLAY_TONES.accentOnLight : CLAY_TONES.accentOnDark),
    ink: tone(light ? CLAY_TONES.inkOnLight : CLAY_TONES.inkOnDark)
  };
}

function clayMaterials(ctx, roles) {
  const mats = { base: makeClay(), shade: makeClay(), accent: makeClay() };
  const roleOf = new Map();
  for (const [role, list] of Object.entries(roles)) for (const m of list) roleOf.set(m, role);
  const replaced = new Set();
  ctx.inner.traverse((o) => {
    if (!o.isMesh || o.material === ctx.screenMat) return;
    const role = roleOf.get(o.material) || 'shade';
    if (role === 'own') return;
    replaced.add(o.material);
    o.material = mats[role];
  });
  replaced.forEach((m) => m.dispose());
  return mats;
}

// ---------------------------------------------------------------------------
// Screen glare: the cover glass mirrors the studio. Every glass material (screen, black border,
// island or notch) adds the reflected light cards to its own colour in linear light, so glare lifts
// dark content, barely shows on white, never changes alpha, and slides as the camera orbits.
// With uGlare at 0 the added code is skipped and pixels are unchanged.
// ---------------------------------------------------------------------------
const GLASS_CARDS = [...STUDIO.cards.filter((c) => c.glass !== 0), ...STUDIO.panels];

function makeGlassUniforms() {
  const dir = [], right = [], up = [], shape = [], light = [];
  for (const c of GLASS_CARDS) {
    const az = c.az * DEG, el = c.el * DEG;
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const r = new THREE.Vector3(0, 1, 0).cross(d).normalize().applyAxisAngle(d, (c.roll || 0) * DEG);
    dir.push(d); right.push(r); up.push(new THREE.Vector3().crossVectors(d, r));
    shape.push(new THREE.Vector2(c.w / c.dist / 2, c.h / c.dist / 2)); // half extents as tangents
    light.push(new THREE.Vector2(...c.grad).multiplyScalar(c.I * (c.glass ?? 1) * STUDIO.intensity));
  }
  return { uGlare: { value: 0 }, uStudioAz: { value: 0 }, uCardDir: { value: dir }, uCardRight: { value: right },
    uCardUp: { value: up }, uCardShape: { value: shape }, uCardLight: { value: light } };
}

const GLASS_VERTEX = `
varying vec3 vGlassPos;
varying vec3 vGlassNormal;
`;
const GLASS_FRAGMENT = `
#define GLASS_CARDS ${GLASS_CARDS.length}
varying vec3 vGlassPos;
varying vec3 vGlassNormal;
uniform float uGlare;
uniform float uStudioAz;
uniform vec3 uCardDir[GLASS_CARDS];
uniform vec3 uCardRight[GLASS_CARDS];
uniform vec3 uCardUp[GLASS_CARDS];
uniform vec2 uCardShape[GLASS_CARDS];
uniform vec2 uCardLight[GLASS_CARDS];
float glassReflection() {
  vec3 v = normalize(cameraPosition - vGlassPos);
  vec3 n = normalize(vGlassNormal);
  float c = dot(n, v);
  if (c <= 0.0) return 0.0;
  vec3 r = reflect(-v, n);
  float ca = cos(uStudioAz), sa = sin(uStudioAz);
  r = vec3(ca * r.x - sa * r.z, r.y, sa * r.x + ca * r.z); // into the studio, which turns with the camera
  float sum = 0.0;
  for (int i = 0; i < GLASS_CARDS; i++) {
    float d = dot(r, uCardDir[i]);
    if (d <= 0.05) continue;
    vec2 p = vec2(dot(r, uCardRight[i]), dot(r, uCardUp[i])) / d;
    vec2 e = smoothstep(vec2(-0.012), vec2(0.012), uCardShape[i] - abs(p));
    sum += e.x * e.y * mix(uCardLight[i].x, uCardLight[i].y, clamp(p.y / uCardShape[i].y * 0.5 + 0.5, 0.0, 1.0));
  }
  return sum * (0.04 + 0.96 * pow(1.0 - c, 5.0)); // Fresnel, glass in air
}
`;

/** Make a mesh's material mirror the studio when glare is on. */
function addGlass(ctx, mesh) {
  const u = ctx.glass;
  mesh.onBeforeRender = (renderer, scene) => { u.uStudioAz.value = scene.environmentRotation.y; };
  mesh.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLASS_VERTEX}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vGlassPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vGlassNormal = mat3(modelMatrix) * normal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLASS_FRAGMENT}`)
      .replace('#include <colorspace_fragment>', `if (uGlare > 0.0) gl_FragColor.rgb += uGlare * glassReflection();
        #include <colorspace_fragment>`);
  };
  return mesh;
}

// ---------------------------------------------------------------------------
// Build context: tracks what the instance owns so dispose() is complete
// ---------------------------------------------------------------------------

function makeContext(meta, opts) {
  const ctx = {
    meta, opts,
    inner: new THREE.Group(),
    textures: [],
    screenMat: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }),
    glass: makeGlassUniforms(),
    screenMesh: null,
    add(geo, mat, parent = ctx.inner, name = '') {
      const m = new THREE.Mesh(geo, mat);
      if (name) m.name = name;
      parent.add(m);
      return m;
    }
  };
  return ctx;
}

// z is the screen plane.
function addScreen(ctx, w, h, r, x, y, z, parent = ctx.inner) {
  const geo = rectGeometry(w, h, r, 24);
  const screen = ctx.add(geo, ctx.screenMat, parent, 'screen');
  screen.position.set(x, y, z);
  addGlass(ctx, screen);
  ctx.screenMesh = screen;
  return screen;
}

// Camera module facing -Z. (x, y) is the centre; zBase is the surface it sits on.
function addLens(ctx, { x, y, zBase, ringR, ringH, glassR, innerR, irisR, ringMat, mats }) {
  const g = new THREE.Group();
  g.position.set(x, y, zBase);
  g.rotation.y = PI;       // face -Z (lens is radially symmetric, so no mirroring concerns)
  ctx.inner.add(g);
  ctx.add(lensRingGeometry(ringR, ringH, glassR), ringMat, g, 'lens-ring');
  const zg = ringH - 0.55;
  const glass = ctx.add(discGeometry(glassR + 0.05), mats.glass, g, 'lens-glass');
  glass.position.z = zg;
  const ring2 = ctx.add(new THREE.RingGeometry(innerR, innerR + (glassR - innerR) * 0.45, 64), mats.element, g);
  ring2.position.z = zg + 0.02;
  const inner = ctx.add(discGeometry(innerR), mats.inner, g);
  inner.position.z = zg + 0.03;
  const iris = ctx.add(discGeometry(irisR, 48), mats.iris, g);
  iris.position.z = zg + 0.05;
  return g;
}

function lensMaterials() {
  return {
    glass: makeLensGlass('#06070B'),
    element: makeLensGlass('#0E1019'),
    inner: makeLensGlass('#0A0F1E'),
    iris: makeLensGlass('#1B2238')
  };
}

// Flat decal disc facing -Z at (x, y, z).
function addBackDisc(ctx, r, mat, x, y, z) {
  const geo = discGeometry(r, 48);
  geo.rotateY(PI);
  const m = ctx.add(geo, mat);
  m.position.set(x, y, z);
  return m;
}

// Row of round holes on the bottom edge (facing -Y).
function bottomHolesGeometry(xs, r) {
  const parts = xs.map(x => { const g = discGeometry(r, 20); g.translate(x, 0, 0); return g; });
  const g = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  g.rotateX(PI / 2); // +Z normal -> -Y
  return g;
}

function bottomPortGeometry(w, h) {
  const g = rectGeometry(w, h, h / 2, 12);
  g.rotateX(PI / 2);
  return g;
}

// ---------------------------------------------------------------------------
// iPhone (Pro style), section 3.2
// ---------------------------------------------------------------------------

const IPHONE_COLORS = {
  natural:         { frame: '#B5AFA6', fr: 0.36, back: '#C6C0B6', br: 0.42, bc: 0.5 },
  silver:          { frame: '#CFCFCD', fr: 0.40, back: '#E2E2E0', br: 0.48, bc: 0.4 },
  black:           { frame: '#2E2E30', fr: 0.42, back: '#232325', br: 0.48, bc: 0.4, lift: 0.5 },
  glacier:         { frame: '#B8CAD8', fr: 0.40, back: '#CAD8E3', br: 0.48, bc: 0.4 },
  burgundy:        { frame: '#5E1626', fr: 0.42, back: '#5E2632', br: 0.48, bc: 0.4, lift: 0.3 },
  'cosmic-orange': { frame: '#DA6A2C', fr: 0.42, back: '#E0763A', br: 0.48, bc: 0.4 },
  'deep-blue':     { frame: '#2A3656', fr: 0.42, back: '#33405A', br: 0.48, bc: 0.4, lift: 0.4 }
};

function buildIphone(ctx) {
  const W = 71.5, H = 149.6, D = 8.25, R = 12.7, B = 0.9, hz = D / 2;
  const frame = makeMetal('#B5AFA6', 0.36);
  const ringMetal = makeMetal('#B5AFA6', 0.22);
  const buttonMetal = makeMetal('#B5AFA6', 0.24);
  const back = makeBackGlass('#C6C0B6', 0.58, 0.25);
  const plateau = new THREE.MeshPhysicalMaterial({ color: '#C6C0B6', metalness: 0, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 });
  const antenna = new THREE.MeshStandardMaterial({ color: '#888888', roughness: 0.55, metalness: 0.1 });
  const blackGlass = makeBlackGlass();
  const camControl = new THREE.MeshPhysicalMaterial({ color: finishMetal('#B5AFA6'), metalness: 1, roughness: 0.3, clearcoat: 0.15, clearcoatRoughness: 0.06 });
  const pureBlack = makePureBlack();
  const lm = lensMaterials();
  const hole = makeBasic('#0A0A0A');

  ctx.add(slabGeometry(W, H, D, R, B), frame, ctx.inner, 'body');

  const front = ctx.add(rectGeometry(69.7, 147.8, 11.8, 32), blackGlass, ctx.inner, 'front-glass');
  front.position.z = hz + 0.02;
  addScreen(ctx, 66.6, 144.8, 10.3, 0, 0, hz + 0.05);

  const island = ctx.add(rectGeometry(20.7, 6.1, 3.05, 24), pureBlack, ctx.inner, 'island');
  island.position.set(0, 67.35, hz + 0.08);
  addGlass(ctx, front); addGlass(ctx, island);
  const glint = ctx.add(discGeometry(1.1, 40), makeBasic('#0B0D18'), ctx.inner);
  glint.position.set(6.3, 67.35, hz + 0.085);

  const bg = rectGeometry(69.7, 147.8, 11.8, 32); bg.rotateY(PI);
  const backGlass = ctx.add(bg, back, ctx.inner, 'back-glass');
  backGlass.position.z = -hz - 0.02;

  // Camera plateau (top-left seen from behind = +X)
  const px = 13.85, py = 52.15;
  const pl = ctx.add(slabGeometry(37.0, 38.5, 1.5, 10.5, 0.5), plateau, ctx.inner, 'camera-plateau');
  pl.position.set(px, py, -hz - 0.75);
  const pz = -hz - 1.5; // plateau rear face
  const P = (u, v) => [px - u, py + v];
  for (const [u, v] of [[-8.6, 9.0], [-8.6, -9.0], [8.6, 0]]) {
    const [x, y] = P(u, v);
    addLens(ctx, { x, y, zBase: pz, ringR: 7.7, ringH: 1.3, glassR: 6.5, innerR: 3.2, irisR: 1.5, ringMat: ringMetal, mats: lm });
  }
  const flashMat = new THREE.MeshStandardMaterial({ color: '#F3EBD3', roughness: 0.5, metalness: 0 });
  const [fx, fy] = P(9.4, 12.2);
  addBackDisc(ctx, 2.6, flashMat, fx, fy, pz - 0.02);
  const flashRing = new THREE.RingGeometry(2.6, 2.95, 48); flashRing.rotateY(PI);
  ctx.add(flashRing, makeLensGlass('#2A2A2C')).position.set(fx, fy, pz - 0.015);
  const [lx, ly] = P(9.4, -12.2);
  addBackDisc(ctx, 2.4, lm.glass, lx, ly, pz - 0.02);
  const [mx, my] = P(0.2, 15.6); // microphone pinhole
  addBackDisc(ctx, 0.45, hole, mx, my, pz - 0.02);

  // Side buttons: 1.0 mm deep, protruding 0.35 mm, small radius so the flat face catches the light
  const btn = (len, x, y, mat, depth = 2.9) => {
    const m = ctx.add(new RoundedBoxGeometry(1.0, len, depth, 3, 0.25), mat, ctx.inner, 'button');
    m.position.set(x, y, 0);
    return m;
  };
  const sx = W / 2 - 0.15;
  btn(5.0, -sx, 45.0, buttonMetal);     // action
  btn(9.6, -sx, 32.5, buttonMetal);     // volume up
  btn(9.6, -sx, 20.5, buttonMetal);     // volume down
  btn(16.5, sx, 30.0, buttonMetal);     // power
  btn(15.0, W / 2 - 0.35, -22.0, camControl); // camera control, nearly flush

  // Bottom: USB-C, speaker and microphone holes
  ctx.add(bottomPortGeometry(8.3, 2.6), hole).position.set(0, -H / 2 - 0.02, 0);
  const holesR = [], holesL = [];
  for (let i = 0; i < 6; i++) { holesR.push(8.4 + i * 1.75); holesL.push(-(8.4 + i * 1.75)); }
  ctx.add(bottomHolesGeometry([...holesR, ...holesL], 0.5), hole).position.set(0, -H / 2 - 0.02, 0);

  // Antenna bands on the flat part of the frame
  const bandZ = D - 2 * B - 0.2;
  const sideBand = (x, y) => {
    const g = new THREE.PlaneGeometry(bandZ, 0.75); g.rotateY(x > 0 ? PI / 2 : -PI / 2);
    ctx.add(g, antenna).position.set(x, y, 0);
  };
  const edgeBand = (x, y) => {
    const g = new THREE.PlaneGeometry(0.75, bandZ); g.rotateX(y > 0 ? -PI / 2 : PI / 2);
    ctx.add(g, antenna).position.set(x, y, 0);
  };
  sideBand(W / 2 + 0.01, 60.5); sideBand(-W / 2 - 0.01, 60.5);
  sideBand(W / 2 + 0.01, -58.0); sideBand(-W / 2 - 0.01, -58.0);
  edgeBand(-17.0, H / 2 + 0.01);
  edgeBand(20.5, -H / 2 - 0.01); edgeBand(-20.5, -H / 2 - 0.01);

  return {
    applyColor(id) {
      const c = IPHONE_COLORS[id];
      const lift = c.lift ?? 1;
      setMetalColor(frame, c.frame, lift); frame.roughness = c.fr;
      setMetalColor(ringMetal, c.frame, lift);
      setMetalColor(buttonMetal, c.frame, lift);
      setMetalColor(camControl, c.frame, lift);
      back.color.copy(finish(c.back, 0.46, 0.55 * lift)); back.roughness = c.br; back.clearcoat = c.bc;
      plateau.color.copy(finish(c.back, 0.46, 0.55 * lift));
      antenna.color.copy(mixColor(c.frame, '#8E8E8C', 0.45));
    },
    clay: { base: [frame, buttonMetal, back, plateau, antenna, camControl], accent: [ringMetal, flashMat] }
  };
}

// ---------------------------------------------------------------------------
// Android (generic flagship), section 3.3
// ---------------------------------------------------------------------------

const ANDROID_COLORS = {
  graphite: { frame: '#3A3B3E', fr: 0.30, back: '#2B2C2F', br: 0.42, bc: 0.5 },
  silver:   { frame: '#D5D6D8', fr: 0.28, back: '#E6E6E4', br: 0.42, bc: 0.5 },
  sage:     { frame: '#A9B3A4', fr: 0.30, back: '#B9C4B4', br: 0.42, bc: 0.5 }
};

function buildAndroid(ctx) {
  const W = 70.0, H = 147.7, D = 7.8, R = 9.0, B = 1.0, hz = D / 2;
  const frame = makeMetal('#3A3B3E', 0.30);
  const ringMetal = makeMetal('#3A3B3E', 0.22);
  const back = makeBackGlass('#2B2C2F', 0.50, 0.35);
  const antenna = new THREE.MeshStandardMaterial({ color: '#555555', roughness: 0.55, metalness: 0.1 });
  const blackGlass = makeBlackGlass();
  const pureBlack = makePureBlack();
  const lm = lensMaterials();
  const hole = makeBasic('#0A0A0A');

  ctx.add(slabGeometry(W, H, D, R, B), frame, ctx.inner, 'body');
  const front = ctx.add(rectGeometry(68.0, 145.7, 8.0, 32), blackGlass, ctx.inner, 'front-glass');
  front.position.z = hz + 0.02;
  addScreen(ctx, 66.6, 144.3, 7.3, 0, 0, hz + 0.05);

  const punch = ctx.add(discGeometry(1.7, 48), pureBlack, ctx.inner, 'punch-hole');
  punch.position.set(0, 67.75, hz + 0.08);
  addGlass(ctx, front); addGlass(ctx, punch);
  ctx.add(discGeometry(0.6, 32), makeBasic('#10131C')).position.set(0, 67.75, hz + 0.085);

  const bg = rectGeometry(68.0, 145.7, 8.0, 32); bg.rotateY(PI);
  ctx.add(bg, back, ctx.inner, 'back-glass').position.z = -hz - 0.02;

  for (const y of [56.0, 41.0, 26.0]) {
    addLens(ctx, { x: 22.0, y, zBase: -hz - 0.02, ringR: 6.0, ringH: 1.2, glassR: 5.0, innerR: 2.6, irisR: 1.2, ringMat: ringMetal, mats: lm });
  }
  const flashMat = new THREE.MeshStandardMaterial({ color: '#F3EBD3', roughness: 0.5, metalness: 0 });
  addBackDisc(ctx, 1.8, flashMat, 9.5, 56.0, -hz - 0.04);
  const fr = new THREE.RingGeometry(1.8, 2.05, 40); fr.rotateY(PI);
  ctx.add(fr, makeLensGlass('#2A2A2C')).position.set(9.5, 56.0, -hz - 0.035);

  const btnMetal = makeMetal('#3A3B3E', 0.24);
  const btn = (len, y) => ctx.add(new RoundedBoxGeometry(1.0, len, 2.6, 3, 0.25), btnMetal, ctx.inner, 'button').position.set(W / 2 - 0.15, y, 0);
  btn(20, 30); btn(10, 8);

  ctx.add(bottomPortGeometry(8.3, 2.6), hole).position.set(0, -H / 2 - 0.02, 0);
  const holes = []; for (let i = 0; i < 7; i++) holes.push(9.0 + i * 1.6);
  ctx.add(bottomHolesGeometry([...holes, -9.0], 0.45), hole).position.set(0, -H / 2 - 0.02, 0);

  const bandZ = D - 2 * B - 0.2;
  for (const [x, y] of [[W / 2 + 0.01, 55], [-W / 2 - 0.01, 55], [W / 2 + 0.01, -55], [-W / 2 - 0.01, -55]]) {
    const g = new THREE.PlaneGeometry(bandZ, 0.75); g.rotateY(x > 0 ? PI / 2 : -PI / 2);
    ctx.add(g, antenna).position.set(x, y, 0);
  }

  return {
    applyColor(id) {
      const c = ANDROID_COLORS[id];
      setMetalColor(frame, c.frame); frame.roughness = c.fr;
      setMetalColor(ringMetal, c.frame); setMetalColor(btnMetal, c.frame);
      back.color.copy(finish(c.back)); back.roughness = c.br; back.clearcoat = c.bc;
      antenna.color.copy(mixColor(c.frame, '#7A7A7A', 0.4));
    },
    clay: { base: [frame, back, antenna, btnMetal], accent: [ringMetal, flashMat] }
  };
}

// ---------------------------------------------------------------------------
// iPad (Pro style), section 3.4
// ---------------------------------------------------------------------------

const IPAD_COLORS = { 'space-black': '#2E2E30', silver: '#DADBDD' };

function buildIpad(ctx) {
  const W = 177.5, H = 249.7, D = 5.3, R = 12.0, B = 0.6, hz = D / 2;
  const alu = makeMetal('#DADBDD', 0.42);
  const plateauMat = makeMetal('#DADBDD', 0.30);
  const ringMetal = makeMetal('#DADBDD', 0.22);
  const blackGlass = makeBlackGlass();
  const lm = lensMaterials();
  const hole = makeBasic('#0A0A0A');

  ctx.add(slabGeometry(W, H, D, R, B), alu, ctx.inner, 'body');
  const front = ctx.add(rectGeometry(176.3, 248.5, 11.4, 32), blackGlass, ctx.inner, 'front-glass');
  front.position.z = hz + 0.02;
  addScreen(ctx, 160.5, 232.8, 3.5, 0, 0, hz + 0.05);
  addGlass(ctx, front);
  ctx.add(discGeometry(0.8, 32), makeBasic('#0B0D18'), ctx.inner, 'front-camera').position.set(84.2, 0, hz + 0.08);

  // Rear camera plateau, 8 mm in from the top-left corner seen from behind (+X)
  const px = 69.75, py = 105.85;
  ctx.add(slabGeometry(22, 22, 1.0, 6, 0.4), plateauMat, ctx.inner, 'camera-plateau').position.set(px, py, -hz - 0.5);
  const pz = -hz - 1.0;
  const P = (u, v) => [px - u, py + v];
  {
    const [x, y] = P(-3.5, 3.5);
    addLens(ctx, { x, y, zBase: pz, ringR: 5.6, ringH: 0.9, glassR: 4.6, innerR: 2.3, irisR: 1.1, ringMat: ringMetal, mats: lm });
  }
  const flashMat = new THREE.MeshStandardMaterial({ color: '#F3EBD3', roughness: 0.5, metalness: 0 });
  { const [x, y] = P(5.0, 5.0); addBackDisc(ctx, 1.6, flashMat, x, y, pz - 0.02); }
  { const [x, y] = P(3.5, -4.0); addBackDisc(ctx, 2.6, lm.glass, x, y, pz - 0.02); addBackDisc(ctx, 1.1, lm.inner, x, y, pz - 0.04); }

  // Buttons
  const btnMetal = makeMetal('#DADBDD', 0.24);
  ctx.add(new RoundedBoxGeometry(11, 0.9, 2.2, 3, 0.25), btnMetal, ctx.inner, 'button').position.set(68, H / 2 - 0.1, 0);
  for (const y of [102, 91]) ctx.add(new RoundedBoxGeometry(0.9, 9, 2.2, 3, 0.25), btnMetal, ctx.inner, 'button').position.set(W / 2 - 0.1, y, 0);

  // Speaker grilles: short rows of holes near the corners of the top and bottom edges
  const xs = [];
  for (const base of [-62, 48]) for (let i = 0; i < 9; i++) xs.push(base + i * 1.6);
  const top = bottomHolesGeometry(xs, 0.4); top.rotateX(PI); // -Y -> +Y
  ctx.add(top, hole).position.set(0, H / 2 + 0.02, 0);
  ctx.add(bottomHolesGeometry(xs.map(x => -x), 0.4), hole).position.set(0, -H / 2 - 0.02, 0);
  ctx.add(bottomPortGeometry(8.3, 2.4), hole).position.set(0, -H / 2 - 0.02, 0);

  return {
    applyColor(id) {
      const c = IPAD_COLORS[id];
      for (const m of [alu, plateauMat, ringMetal, btnMetal]) setMetalColor(m, c);
    },
    clay: { base: [alu, plateauMat, btnMetal], accent: [ringMetal, flashMat] }
  };
}

function roundedRectPoints(w, h, r, inset, segs) {
  const pts = [];
  const corners = [[w / 2 - r, -h / 2 + r, -PI / 2], [w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, PI / 2], [-w / 2 + r, -h / 2 + r, PI]];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (i / segs) * PI / 2;
      pts.push(new THREE.Vector2(cx + (r - inset) * Math.cos(a), cy + (r - inset) * Math.sin(a)));
    }
  }
  return pts;
}

function sweptSlabGeometry(w, h, r, profile, segs = 24) {
  const rings = profile.map(([inset, z]) => ({ pts: roundedRectPoints(w, h, r, inset, segs), z }));
  const n = rings[0].pts.length;
  const pos = [], idx = [];
  for (const { pts, z } of rings) for (const p of pts) pos.push(p.x, p.y, z);
  for (let k = 0; k < rings.length - 1; k++) {
    for (let j = 0; j < n; j++) {
      const a = k * n + j, b = k * n + (j + 1) % n, c = (k + 1) * n + j, d = (k + 1) * n + (j + 1) % n;
      idx.push(a, c, b, b, c, d);
    }
  }
  const side = new THREE.BufferGeometry();
  side.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  side.setIndex(idx);
  side.computeVertexNormals();
  const cap = ({ pts, z }, facing) => {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
    if (facing < 0) g.rotateY(PI);
    g.translate(0, 0, z);
    g.deleteAttribute('uv');
    const flat = g.toNonIndexed();
    g.dispose();
    return flat;
  };
  const parts = [side.toNonIndexed(), cap(rings[0], 1), cap(rings[rings.length - 1], -1)];
  side.dispose();
  const out = mergeGeometries(parts, false);
  parts.forEach(p => p.dispose());
  return out;
}

const TABLET_COLORS = {
  hazel:     { body: '#7E8579', bezel: '#050506' },
  porcelain: { body: '#E7E2D8', bezel: '#E4E1DB' },
  rose:      { body: '#E8D0CA', bezel: '#E4E1DB' }
};

function buildAndroidTablet(ctx) {
  const W = 169.0, H = 258.0, D = 8.1, R = 17.0, hz = D / 2;
  const RF = 0.8, RBX = 4.2, RBZ = 3.6;
  const profile = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * PI / 2;
    profile.push([RF - RF * Math.sin(a), hz - RF + RF * Math.cos(a)]);
  }
  for (let i = 0; i <= 14; i++) {
    const b = (i / 14) * PI / 2;
    profile.push([RBX - RBX * Math.cos(b), -hz + RBZ - RBZ * Math.sin(b)]);
  }
  const zc = (RBZ - RF) / 2;

  const body = new THREE.MeshPhysicalMaterial({ color: '#8B9287', metalness: 0, roughness: 0.62, specularIntensity: 0.45 });
  const btnMat = new THREE.MeshPhysicalMaterial({ color: '#8B9287', metalness: 0, roughness: 0.5, specularIntensity: 0.5 });
  const rocker = makeMetal('#8B9287', 0.22);
  const ringMetal = makeMetal('#8B9287', 0.3);
  const pins = makeMetal('#C4C5C7', 0.28);
  const bezel = makeBlackGlass();
  const lm = lensMaterials();
  const hole = makeBasic('#0A0A0A');

  ctx.add(sweptSlabGeometry(W, H, R, profile), body, ctx.inner, 'body');
  const front = ctx.add(rectGeometry(W - 2 * RF, H - 2 * RF, R - RF, 32), bezel, ctx.inner, 'front-glass');
  front.position.z = hz + 0.02;
  addScreen(ctx, 147.4, 235.84, 6.0, 0, 0, hz + 0.05);
  addGlass(ctx, front);
  const camX = (147.4 / 2 + W / 2) / 2;
  ctx.add(discGeometry(1.0, 32), makeBasic('#0B0D18'), ctx.inner, 'front-camera').position.set(camX, 0, hz + 0.08);

  addLens(ctx, { x: 70.0, y: -114.5, zBase: -hz - 0.02, ringR: 4.4, ringH: 0.7, glassR: 3.4, innerR: 1.7, irisR: 0.8, ringMat: ringMetal, mats: lm });
  for (const y of [-6, -2, 2, 6]) addBackDisc(ctx, 0.9, pins, -66.0, y, -hz - 0.02);

  const side = (geo, x, y) => ctx.add(geo, hole).position.set(x, y, zc);
  ctx.add(new RoundedBoxGeometry(1.0, 15, 2.4, 3, 0.3), btnMat, ctx.inner, 'button').position.set(W / 2 - 0.2, -95, zc);
  ctx.add(new RoundedBoxGeometry(17, 1.0, 2.2, 3, 0.3), rocker, ctx.inner, 'button').position.set(43, -H / 2 + 0.2, zc);

  const up = (g) => { g.rotateX(PI); return g; };
  const slot = () => { const g = rectGeometry(10, 1.2, 0.6, 12); g.rotateX(PI / 2); return g; };
  side(up(bottomPortGeometry(8.3, 2.5)), 0, H / 2 + 0.02);
  for (const x of [-60, 60]) {
    side(up(slot()), x, H / 2 + 0.02);
    side(slot(), x, -H / 2 - 0.02);
  }
  const mic = (y) => { const g = discGeometry(0.45, 20); g.rotateY(PI / 2); side(g, W / 2 + 0.02, y); };
  mic(25); mic(70);

  return {
    applyColor(id) {
      const c = TABLET_COLORS[id];
      body.color.copy(finish(c.body));
      btnMat.color.copy(finish(c.body));
      setMetalColor(rocker, c.body); setMetalColor(ringMetal, c.body);
      bezel.color.set(c.bezel);
    },
    clay: { base: [body, btnMat, rocker], accent: [ringMetal, pins] }
  };
}

// ---------------------------------------------------------------------------
// MacBook (Pro 14 style), section 3.5
// ---------------------------------------------------------------------------

// The deck mirrors the bright studio sweep behind the laptop, so Space Black uses its swatch as the
// metal tint without the dark-finish lift (it must stay darker than #6A6A6E at any orbit angle).
const MACBOOK_COLORS = {
  'space-black': { color: '#2B2C2E', r: 0.52, env: 0.85, lift: false },  // env scales the tint
  silver:        { color: '#D3D4D6', r: 0.38, env: 1.0 }
};

function makeGrilleTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff';
  for (const [x, y] of [[16, 16], [48, 48], [48, -16], [-16, 48], [80, 48], [48, 80]]) {
    g.beginPath(); g.arc(x, y, 10, 0, PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function buildMacbook(ctx) {
  const BW = 312.6, BD = 221.2, BT = 11.5;
  const hinge = -BD / 2;     // z of hinge edge
  const fromHinge = d => hinge + d;
  const alu = makeMetal('#2B2C2E', 0.42);
  const lidAlu = makeMetal('#2B2C2E', 0.42);
  const trackpad = makeMetal('#2B2C2E', 0.33);
  const groove = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.7, metalness: 0.3 });
  const scoop = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.6, metalness: 0.6 });
  const well = new THREE.MeshStandardMaterial({ color: '#0A0A0B', roughness: 0.85 });
  // Keys are seen at a grazing angle in most views, where full dielectric Fresnel turns them grey.
  const keyMat = new THREE.MeshPhysicalMaterial({ color: '#1C1C1F', roughness: 0.5, specularIntensity: 0.45 });
  const hingeMat = new THREE.MeshStandardMaterial({ color: '#0C0C0D', roughness: 0.5, metalness: 0.3 });
  const portMat = new THREE.MeshStandardMaterial({ color: '#0A0A0B', roughness: 0.6 });
  const blackGlass = makeBlackGlass();
  const pureBlack = makePureBlack();
  const grilleTex = makeGrilleTexture();
  ctx.textures.push(grilleTex);
  const grilleMat = new THREE.MeshStandardMaterial({ color: '#030303', roughness: 0.9, alphaMap: grilleTex, transparent: true, opacity: 0.9, depthWrite: false });

  // Base: rotateX(-PI/2) maps shape Y to -Z and extrusion Z to +Y
  const baseGeo = slabGeometry(BW, BD, BT, 11, 1.2);
  baseGeo.rotateX(-PI / 2);
  baseGeo.translate(0, -BT / 2, 0);
  ctx.add(baseGeo, alu, ctx.inner, 'base');

  const deckPlane = (w, d, r, x, z, y, mat, name) => {
    const g = rectGeometry(w, d, r, 16);
    g.rotateX(-PI / 2);
    const m = ctx.add(g, mat, ctx.inner, name);
    m.position.set(x, y, z);
    return m;
  };

  // Keyboard well
  const wz = fromHinge((13.0 + 125.0) / 2);
  deckPlane(274.4, 112.0, 4.0, 0, wz, 0.02, well, 'keyboard-well');

  // Keys
  const PX = 18.7, PZ = 18.2, KD = 15.9, HALF = 6.9;
  const ones = n => Array(n).fill(1);
  const rows = [
    [1.5, ...ones(12), 1],
    [...ones(13), 1.5],
    [1.5, ...ones(13)],
    [1.75, ...ones(11), 1.75],
    [2.25, ...ones(10), 2.25],
    [1, 1, 1, 1.25, 5, 1.25, 1]
  ];
  const keyGeos = [];
  const keyGeo = (kw, kd, x, z) => {
    const g = new THREE.ExtrudeGeometry(roundedRectShape(kw, kd, 1.6), {
      depth: 0.5, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 2, curveSegments: 4 });
    const s = smoothExtrude(g);
    s.rotateX(-PI / 2);       // extrusion Z -> +Y, spans y -0.15..0.65
    s.translate(x, 0.1, z);   // top at y = 0.75
    keyGeos.push(s);
  };
  const rowW = 14.5 * PX;
  const z0 = wz - (6 * PZ) / 2;
  rows.forEach((row, ri) => {
    const zc = z0 + PZ * (ri + 0.5);
    let x = -rowW / 2;
    for (const u of row) {
      keyGeo(u * PX - 2.3, KD, x + (u * PX) / 2, zc);
      x += u * PX;
    }
    if (ri === 5) {
      const front = zc + PZ / 4, rear = zc - PZ / 4, kw = PX - 2.3;
      keyGeo(kw, HALF, x + PX * 0.5, front);           // left
      keyGeo(kw, HALF, x + PX * 1.5, rear);            // up
      keyGeo(kw, HALF, x + PX * 1.5, front);           // down
      keyGeo(kw, HALF, x + PX * 2.5, front);           // right
    }
  });
  const keysGeo = mergeGeometries(keyGeos, false);
  keyGeos.forEach(g => g.dispose());
  ctx.add(keysGeo, keyMat, ctx.inner, 'keys');

  // Speaker grilles either side of the keyboard
  for (const sx of [-1, 1]) {
    const gw = 11.5, gd = 106;
    const g = new THREE.PlaneGeometry(gw, gd);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gw / 0.95, uv.getY(i) * gd / 0.95);
    g.rotateX(-PI / 2);
    const m = ctx.add(g, grilleMat, ctx.inner, 'speaker-grille');
    m.position.set(sx * 146.5, 0.03, wz);
  }

  // Trackpad
  const tz = fromHinge((132.0 + 214.0) / 2);
  deckPlane(130.6, 82.6, 3.3, 0, tz, 0.01, groove, 'trackpad-groove');
  deckPlane(130, 82, 3.0, 0, tz, 0.02, trackpad, 'trackpad');

  // Lid scoop at the front edge
  deckPlane(70, 2.2, 1.1, 0, fromHinge(219.5), 0.02, scoop, 'lid-scoop');

  // Side ports (left faces -X, right faces +X)
  const sidePort = (side, w, h, r, z, y) => {
    const g = rectGeometry(w, h, r, 12);
    g.rotateY(side < 0 ? -PI / 2 : PI / 2);
    ctx.add(g, portMat, ctx.inner, 'port').position.set(side * (BW / 2 + 0.02), y, z);
  };
  const py = -5.6;
  sidePort(-1, 16.0, 2.6, 1.3, fromHinge(28), py);    // MagSafe
  sidePort(-1, 8.4, 3.0, 1.5, fromHinge(48), py);     // USB-C
  sidePort(-1, 8.4, 3.0, 1.5, fromHinge(62), py);     // USB-C
  sidePort(-1, 3.5, 3.5, 1.75, fromHinge(84), py);    // headphone
  sidePort(1, 14.0, 4.6, 0.8, fromHinge(30), py);     // HDMI
  sidePort(1, 8.4, 3.0, 1.5, fromHinge(50), py);      // USB-C
  sidePort(1, 24.5, 1.6, 0.8, fromHinge(150), py);    // SD card

  // Hinge
  const hingeGeo = new THREE.CylinderGeometry(3.4, 3.4, 262, 32);
  hingeGeo.rotateZ(PI / 2);
  ctx.add(hingeGeo, hingeMat, ctx.inner, 'hinge').position.set(0, 0.4, hinge + 3.2);

  // Lid: pivot at its bottom edge
  const lid = new THREE.Group();
  lid.name = 'lid';
  lid.position.set(0, 1.6, hinge + 4.2);
  lid.rotation.x = -12 * DEG;
  ctx.inner.add(lid);
  const LH = 217.0, LT = 3.6, lz = LT / 2;
  const shell = slabGeometry(BW, LH, LT, 7.5, 0.8);
  shell.translate(0, LH / 2, 0);
  ctx.add(shell, lidAlu, lid, 'lid-shell');
  const glass = ctx.add(rectGeometry(311.0, 215.4, 6.7, 32), blackGlass, lid, 'lid-glass');
  glass.position.set(0, LH / 2, lz + 0.02);
  const glassTop = LH / 2 + 215.4 / 2;
  const sTop = glassTop - 4.2;
  addScreen(ctx, 302.4, 196.4, [2.6, 2.6, 0, 0], 0, sTop - 196.4 / 2, lz + 0.05, lid);
  const notch = ctx.add(rectGeometry(37.0, 6.7, [0, 0, 1.6, 1.6], 16), makePureBlack(), lid, 'notch');
  const ny = sTop + 0.3 - 6.7 / 2;
  notch.position.set(0, ny, lz + 0.08);
  addGlass(ctx, glass); addGlass(ctx, notch);
  ctx.add(discGeometry(0.9, 32), makeBasic('#0B0D18'), lid).position.set(0, ny, lz + 0.085);

  ctx.lid = lid;
  ctx.macbookFrame = { BW, BD, BT, LH, LT };

  return {
    applyColor(id) {
      const c = MACBOOK_COLORS[id];
      const tint = (c.lift === false ? new THREE.Color(c.color) : finishMetal(c.color)).multiplyScalar(c.env);
      for (const m of [alu, lidAlu]) { m.color.copy(tint); m.roughness = c.r; }
      trackpad.color.copy(tint).multiplyScalar(0.96);
      groove.color.copy(scaledColor(c.color, 0.6));
      scoop.color.copy(scaledColor(c.color, 0.7));
    },
    clay: { base: [alu, lidAlu], accent: [keyMat, trackpad, groove], own: [grilleMat] },
    applyClay(palette) {
      grilleMat.color.copy(palette.shade);
    }
  };
}

// ---------------------------------------------------------------------------
// Browser window, section 3.6
// ---------------------------------------------------------------------------

const TRAFFIC_LIGHTS = [['#FF5F57', '#E0443E'], ['#FEBC2E', '#DEA123'], ['#28C840', '#1AAB29']];
const BROWSER_COLORS = {
  light: { slab: '#E4E4E7', bar: '#ECECEE', hair: '#D5D5D8', glyph: '#9A9AA0', pill: '#FFFFFF', text: '#3A3A3D', pillLine: 'rgba(0,0,0,0.06)', lights: TRAFFIC_LIGHTS },
  dark:  { slab: '#1E1E21', bar: '#2A2A2E', hair: '#1A1A1C', glyph: '#6E6E73', pill: '#1C1C1F', text: '#D0D0D4', pillLine: 'rgba(255,255,255,0.04)', lights: TRAFFIC_LIGHTS }
};

function clayChrome(palette) {
  const hex = (color) => '#' + color.getHexString();
  const lights = Array(3).fill([hex(palette.shade), hex(palette.shade)]);
  return { bar: hex(palette.base), hair: hex(palette.shade), glyph: hex(palette.shade), pill: hex(palette.accent),
    text: hex(palette.ink), pillLine: 'rgba(0,0,0,0)', lights };
}

function drawChrome(canvas, c, urlText) {
  const S = 12.8; // px per mm
  const g = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, cy = H / 2;
  g.clearRect(0, 0, W, H);
  g.fillStyle = c.bar; g.fillRect(0, 0, W, H);
  g.fillStyle = c.hair; g.fillRect(0, H - 1.5, W, 1.5);

  // Traffic lights
  const lights = [6.5, 11.9, 17.3].map((x, i) => [x, ...c.lights[i]]);
  for (const [x, fill, edge] of lights) {
    g.beginPath(); g.arc(x * S, cy, 1.5 * S, 0, PI * 2);
    g.fillStyle = fill; g.fill();
    g.lineWidth = 0.08 * S; g.strokeStyle = edge; g.stroke();
  }

  // Back / forward chevrons
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = 0.35 * S;
  const chev = (x, dir, alpha) => {
    g.globalAlpha = alpha;
    g.strokeStyle = c.glyph;
    g.beginPath();
    g.moveTo((x + 0.55 * dir) * S, cy - 1.15 * S);
    g.lineTo((x - 0.55 * dir) * S, cy);
    g.lineTo((x + 0.55 * dir) * S, cy + 1.15 * S);
    g.stroke();
    g.globalAlpha = 1;
  };
  chev(28, 1, 1);
  chev(35, -1, 0.55);

  // URL pill
  const pw = 150 * S, ph = 7.2 * S, px = (W - pw) / 2, py = cy - ph / 2, pr = 3.6 * S;
  g.beginPath(); g.roundRect(px, py, pw, ph, pr);
  g.fillStyle = c.pill; g.fill();
  g.lineWidth = 1.5; g.strokeStyle = c.pillLine; g.stroke();

  // Padlock at pill left + 5 mm (2.2 mm tall)
  const lx = px + 5 * S, lh = 2.2 * S, bw = 1.5 * S, bh = 1.15 * S;
  g.fillStyle = c.glyph; g.strokeStyle = c.glyph;
  g.beginPath(); g.roundRect(lx - bw / 2, cy + lh / 2 - bh, bw, bh, 0.2 * S); g.fill();
  g.lineWidth = 0.22 * S;
  g.beginPath(); g.arc(lx, cy + lh / 2 - bh, 0.5 * S, PI, 0); g.lineTo(lx + 0.5 * S, cy + lh / 2 - bh + 0.1 * S);
  g.moveTo(lx - 0.5 * S, cy + lh / 2 - bh); g.lineTo(lx - 0.5 * S, cy + lh / 2 - bh + 0.1 * S); g.stroke();

  // URL text, centred
  g.fillStyle = c.text;
  g.font = `500 ${Math.round(3.0 * S)}px -apple-system, "Segoe UI", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let t = String(urlText == null ? 'yourproduct.com' : urlText);
  const maxW = pw - 20 * S;
  while (t.length > 1 && g.measureText(t).width > maxW) t = t.slice(0, -2) + '\u2026';
  g.fillText(t, W / 2, cy + 0.1 * S);

  // Reload glyph at the right end of the pill
  const rx = px + pw - 5 * S;
  g.lineWidth = 0.28 * S; g.strokeStyle = c.glyph;
  g.beginPath(); g.arc(rx, cy, 1.0 * S, -PI * 0.35, PI * 1.45); g.stroke();
  g.beginPath();
  const ax = rx + Math.cos(-PI * 0.35) * S, ay = cy + Math.sin(-PI * 0.35) * S;
  g.moveTo(ax - 0.55 * S, ay - 0.35 * S); g.lineTo(ax + 0.1 * S, ay + 0.05 * S); g.lineTo(ax - 0.1 * S, ay + 0.7 * S);
  g.stroke();

  // Right-hand toolbar glyphs: share, new tab, tab overview
  g.lineWidth = 0.3 * S; g.strokeStyle = c.glyph;
  const sx = W - 30 * S;
  g.beginPath();
  g.moveTo(sx - 1.0 * S, cy - 0.6 * S); g.lineTo(sx - 1.4 * S, cy - 0.6 * S); g.lineTo(sx - 1.4 * S, cy + 1.8 * S);
  g.lineTo(sx + 1.4 * S, cy + 1.8 * S); g.lineTo(sx + 1.4 * S, cy - 0.6 * S); g.lineTo(sx + 1.0 * S, cy - 0.6 * S);
  g.moveTo(sx, cy + 0.6 * S); g.lineTo(sx, cy - 2.0 * S);
  g.moveTo(sx - 0.8 * S, cy - 1.2 * S); g.lineTo(sx, cy - 2.0 * S); g.lineTo(sx + 0.8 * S, cy - 1.2 * S);
  g.stroke();
  const nx = W - 21.5 * S;
  g.beginPath(); g.moveTo(nx - 1.3 * S, cy); g.lineTo(nx + 1.3 * S, cy); g.moveTo(nx, cy - 1.3 * S); g.lineTo(nx, cy + 1.3 * S); g.stroke();
  const tx = W - 13 * S;
  g.beginPath(); g.roundRect(tx - 1.5 * S, cy - 1.0 * S, 2.4 * S, 2.4 * S, 0.35 * S); g.stroke();
  g.beginPath(); g.moveTo(tx - 0.6 * S, cy - 1.6 * S); g.lineTo(tx + 1.1 * S, cy - 1.6 * S);
  g.quadraticCurveTo(tx + 1.5 * S, cy - 1.6 * S, tx + 1.5 * S, cy - 1.2 * S); g.lineTo(tx + 1.5 * S, cy + 0.5 * S); g.stroke();
}

function buildBrowser(ctx) {
  const W = 320, H = 213, D = 2.0, hz = D / 2;
  const slab = new THREE.MeshStandardMaterial({ color: '#E4E4E7', roughness: 0.6, metalness: 0 });
  ctx.add(slabGeometry(W, H, D, 3.0, 0.3), slab, ctx.inner, 'window');

  addScreen(ctx, 320, 200, [0, 0, 3, 3], 0, -6.5, hz + 0.05);

  const canvas = document.createElement('canvas');
  canvas.width = 4096; canvas.height = 166;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  ctx.textures.push(tex);
  const barMat = ctx.opts.style === 'clay' ? makeClay(tex) : new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false });
  const bar = ctx.add(rectGeometry(320, 13, [3, 3, 0, 0], 16), barMat, ctx.inner, 'chrome-bar');
  bar.position.set(0, 100, hz + 0.05);

  let colorId = ctx.meta.defaultColor;
  let clayColors = null;
  let url = ctx.opts.urlText == null ? 'yourproduct.com' : ctx.opts.urlText;
  const redraw = () => { drawChrome(canvas, clayColors || BROWSER_COLORS[colorId], url); tex.needsUpdate = true; };

  return {
    applyColor(id) { colorId = id; slab.color.set(BROWSER_COLORS[id].slab); redraw(); },
    setUrlText(text) { url = text == null ? '' : String(text); redraw(); },
    clay: { base: [slab], own: [barMat] },
    applyClay(palette) { clayColors = clayChrome(palette); redraw(); }
  };
}

const BUILDERS = { iphone: buildIphone, android: buildAndroid, ipad: buildIpad, 'android-tablet': buildAndroidTablet, macbook: buildMacbook, browser: buildBrowser };

// ---------------------------------------------------------------------------
// Public builder
// ---------------------------------------------------------------------------

export function buildDevice(id, opts = {}) {
  if (!Object.hasOwn(DEVICES, id) || !Object.hasOwn(BUILDERS, id)) throw new Error('Unknown device: ' + id);
  const meta = DEVICES[id];
  const ctx = makeContext(meta, opts || {});
  const api = BUILDERS[id](ctx);

  const group = new THREE.Group();
  group.name = 'device-' + id;
  group.add(ctx.inner);

  // Centre the bounding box on the origin
  ctx.inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(ctx.inner, true);
  const centre = box.getCenter(new THREE.Vector3());
  ctx.inner.position.sub(centre);
  group.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(group, true);
  const boundsSize = box2.getSize(new THREE.Vector3());

  let framePoints, groundShadow = null;
  if (id === 'macbook') {
    const { BW, BD, BT, LH, LT } = ctx.macbookFrame;
    framePoints = [];
    for (const x of [-BW / 2, BW / 2]) for (const y of [-BT, 0]) for (const z of [-BD / 2, BD / 2]) {
      framePoints.push(new THREE.Vector3(x, y, z).sub(centre));
    }
    ctx.lid.updateMatrix();
    for (const x of [-BW / 2, BW / 2]) for (const z of [-LT / 2, LT / 2]) {
      framePoints.push(new THREE.Vector3(x, LH, z).applyMatrix4(ctx.lid.matrix).sub(centre));
    }
    groundShadow = { width: 312.6, depth: 221.2, radius: 11, y: -BT - centre.y, z: -centre.z };
  } else {
    framePoints = [];
    for (const x of [box2.min.x, box2.max.x]) for (const y of [box2.min.y, box2.max.y]) for (const z of [box2.min.z, box2.max.z]) {
      framePoints.push(new THREE.Vector3(x, y, z));
    }
  }

  const screenMat = ctx.screenMat;
  const setScreenTexture = (tex) => {
    screenMat.map = tex || null;
    screenMat.color.set(tex ? 0xffffff : 0x0B0B0C);
    screenMat.needsUpdate = true;
  };
  setScreenTexture(opts && opts.screenTexture ? opts.screenTexture : null);

  const colorIds = meta.colors.map(c => c.id);
  let currentColor = null;
  const setColor = (colorId) => {
    const cid = colorIds.includes(colorId) ? colorId : meta.defaultColor;
    currentColor = cid;
    api.applyColor(cid);
  };
  setColor(opts && opts.colorId ? opts.colorId : meta.defaultColor);

  if (api.setUrlText && opts && opts.urlText != null) api.setUrlText(opts.urlText);

  const clay = opts && opts.style === 'clay' ? clayMaterials(ctx, api.clay) : null;
  const setClayColor = (hex) => {
    if (!clay) return;
    const palette = clayPalette(hex);
    for (const tone of ['base', 'shade', 'accent']) clay[tone].color.copy(palette[tone]);
    if (api.applyClay) api.applyClay(palette);
  };
  setClayColor(opts && opts.clayColor ? opts.clayColor : DEFAULT_CLAY);

  const inst = {
    id,
    group,
    screenMesh: ctx.screenMesh,
    setScreenTexture,
    setColor,
    setClayColor,
    setGlare(on) { ctx.glass.uGlare.value = on ? 1 : 0; },
    framePoints,
    boundsSize,
    groundShadow,
    get colorId() { return currentColor; },
    dispose() {
      const geos = new Set(), mats = new Set();
      group.traverse(o => {
        if (o.geometry) geos.add(o.geometry);
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m));
      });
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());          // does not dispose maps, so the app's screen texture survives
      ctx.textures.forEach(t => t.dispose());
      if (group.parent) group.parent.remove(group);
    }
  };
  if (api.setUrlText) inst.setUrlText = (text) => api.setUrlText(text);
  return inst;
}
