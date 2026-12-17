// Temporary stand-in for devices.js with the same exports (SPEC 2.4).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const DEVICES = Object.freeze({
  iphone: {
    id:'iphone', label:'iPhone', kind:'phone', viewSet:'slab', shadow:'drop',
    body:{ width:71.5, height:149.6, depth:8.25, radius:12.7 },
    screen:{ width:66.6, height:144.8, radius:10.3, px:{ w:1206, h:2622 } },
    colors:[
      { id:'black-titanium', label:'Black Titanium', swatch:'#3A3A3C' },
      { id:'natural',        label:'Natural',        swatch:'#B5AFA6' },
      { id:'white',          label:'White',          swatch:'#E9E7E1' },
      { id:'desert',         label:'Desert',         swatch:'#C4A48C' } ],
    defaultColor:'natural', supportsLandscape:true, defaultOrientation:'portrait', defaultView:'tilt-left' },
  android: {
    id:'android', label:'Android', kind:'phone', viewSet:'slab', shadow:'drop',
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
  macbook: {
    id:'macbook', label:'MacBook', kind:'laptop', viewSet:'laptop', shadow:'ground',
    body:{ width:312.6, height:221.2, depth:15.5, radius:11 },
    screen:{ width:302.4, height:196.4, radius:[2.6,2.6,0,0], px:{ w:3024, h:1964 } },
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

export const DEVICE_ORDER = ['iphone', 'android', 'ipad', 'macbook', 'browser'];

export function buildDevice(id, opts = {}) {
  const meta = DEVICES[id];
  if (!meta) throw new Error('Unknown device: ' + id);
  const colorId = opts.colorId || meta.defaultColor;

  let w = meta.body.width, h = meta.body.height, d = meta.body.depth;
  if (id === 'macbook') { h = 217; d = 3.6; }
  const r = Math.min(Array.isArray(meta.body.radius) ? meta.body.radius[0] : meta.body.radius, d / 2);

  const group = new THREE.Group();
  group.name = 'stub-' + id;

  // Slab outline uses the real corner radius so framing matches devices.js closely.
  let bodyGeo;
  const rr = Array.isArray(meta.body.radius) ? meta.body.radius[0] : meta.body.radius;
  if (meta.viewSet === 'slab') {
    const s = new THREE.Shape();
    const x0 = -w / 2, y0 = -h / 2;
    s.moveTo(x0 + rr, y0);
    s.lineTo(x0 + w - rr, y0); s.absarc(x0 + w - rr, y0 + rr, rr, -Math.PI / 2, 0, false);
    s.lineTo(x0 + w, y0 + h - rr); s.absarc(x0 + w - rr, y0 + h - rr, rr, 0, Math.PI / 2, false);
    s.lineTo(x0 + rr, y0 + h); s.absarc(x0 + rr, y0 + h - rr, rr, Math.PI / 2, Math.PI, false);
    s.lineTo(x0, y0 + rr); s.absarc(x0 + rr, y0 + rr, rr, Math.PI, Math.PI * 1.5, false);
    bodyGeo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 16 });
    bodyGeo.translate(0, 0, -d / 2);
  } else {
    bodyGeo = new RoundedBoxGeometry(w, h, d, 4, r);
  }
  const swatch = (meta.colors.find((c) => c.id === colorId) || meta.colors[0]).swatch;
  const bodyMat = new THREE.MeshStandardMaterial({ color: swatch, roughness: 0.45, metalness: 0.6 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);

  const sw = meta.screen.width, sh = meta.screen.height;
  let sy = 0;
  if (id === 'browser') sy = -6.5;
  if (id === 'macbook') sy = (h / 2 - 4.2 - 0.8) - sh / 2;
  const screenGeo = new THREE.PlaneGeometry(sw, sh);
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(0, sy, d / 2 + 0.05);
  group.add(screenMesh);

  function setScreenTexture(tex) {
    screenMat.map = tex || null;
    screenMat.color.set(tex ? 0xffffff : 0x0b0b0c);
    screenMat.needsUpdate = true;
  }
  setScreenTexture(opts.screenTexture || null);

  const hw = w / 2, hh = h / 2, hd = d / 2;
  const framePoints = [];
  for (const x of [-hw, hw]) for (const y of [-hh, hh]) for (const z of [-hd, hd]) framePoints.push(new THREE.Vector3(x, y, z));

  return {
    id,
    group,
    screenMesh,
    setScreenTexture,
    setColor(c) {
      const col = meta.colors.find((x) => x.id === c);
      if (col) bodyMat.color.set(col.swatch);
    },
    setGlare() {},
    setUrlText: id === 'browser' ? () => {} : undefined,
    framePoints,
    boundsSize: new THREE.Vector3(w, h, d),
    groundShadow: null,
    dispose() {
      bodyGeo.dispose(); bodyMat.dispose(); screenGeo.dispose(); screenMat.dispose();
    }
  };
}
