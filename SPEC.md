# Device Mockup Generator: Build Spec (v1)

Working title: **Frame**. A static, no-build web page. Drop a screenshot, pick a device and a view, export a high-res PNG.
Audience: product, marketing and design people. Desktop Chrome and Safari are primary. UI copy is British English and contains no em-dashes.

Conventions used throughout: units are millimetres, angles are degrees unless a code line says radians, colours are sRGB hex. "MUST" is binding. Numbers are decisions, not suggestions; tune only where the text says "tunable".

---

## 1. Architecture and files

No bundler. ES modules, three.js r170 via importmap. Only `cdn.jsdelivr.net` is contacted. No fonts, images or models are downloaded.

```html
<script type="importmap">
{ "imports": {
  "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
} }
</script>
<script type="module" src="./app.js"></script>
```

| File | Owner | Responsibility |
|---|---|---|
| `devices.js` | A | `DEVICES` metadata and `buildDevice()`. Pure three.js geometry and materials. No DOM access except creating canvases for small textures. No knowledge of camera, views, UI. |
| `index.html` | B | Markup, importmap, inline `<style>` (design tokens + layout). |
| `app.js` | B | Bootstrap, state store, UI wiring, `window.__mockup`. |
| `stage.js` | B | Renderer, environment, lights, group hierarchy, framing, orbit, transitions, on-demand render loop, ground shadow plane. |
| `views.js` | B | `VIEWS` preset tables and `SHADOWS` presets (pure data). |
| `screen.js` | B | Screenshot to `CanvasTexture` (fit modes, landscape pre-rotation, resolution rule). |
| `demo.js` | B | Procedural demo screenshots. |
| `export.js` | B | Compositing (background, shadow, device), size guard, PNG download, clipboard. |
| `devices.stub.js` | B | Temporary stand-in for `devices.js` with the same exports. Deleted at integration. |

No shared constants file. The only shared surface is the `devices.js` contract in section 2. B loads devices like this so both streams can work in parallel:

```js
const useStub = new URLSearchParams(location.search).has('stub');
const { DEVICES, buildDevice } = await import(useStub ? './devices.stub.js' : './devices.js')
  .catch(() => import('./devices.stub.js'));
```

### Scene graph (B owns everything above `device.group`)

```
scene
 ├─ rollGroup            rotation.z = view roll
 │   └─ poseGroup        rotation.x = view pose (0 upright, -90deg lying flat, screen up)
 │       └─ orientGroup  rotation.z = 0 (portrait) or +90deg (landscape, counter-clockwise seen from front)
 │           ├─ device.group        (from buildDevice)
 │           └─ groundShadowMesh    (only when device.groundShadow != null)
 ├─ keyLight, rimLight (DirectionalLight, repositioned every fit)
 └─ camera (PerspectiveCamera)
```

Views are defined as a device pose (`rx`, `roll`) plus a camera orbit position (`az`, `el`, `fov`). The camera always orbits a static world; the environment map never rotates.

### Render layers in the DOM (preview)

```
.stage (fills main area)
 ├─ .frame-bg        div positioned at the output frame rect; CSS background (checkerboard, solid or gradient)
 ├─ canvas#shadow    2D canvas, stage-sized, backing store at 0.5 x the GL backing size
 ├─ canvas#gl        WebGL canvas, stage-sized, transparent
 └─ .frame-outline   1px outline at the frame rect + size badge
```

`#shadow` and `#gl` carry `clip-path: inset(top right bottom left)` equal to the frame rect, so nothing draws outside the output frame. Canvases resize only on window resize, never during transitions.

Why the shadow is a 2D layer: render targets in three.js bypass per-material `toneMapped:false`, which would break the true-colour screen. So the device is always rendered straight to the default framebuffer, and the soft shadow is produced from that image's alpha channel on a 2D canvas. The same function draws the shadow for preview and export, so they match.

---

## 2. Module contract: `devices.js`

### 2.1 Exports

```js
export const DEVICES;                         // frozen object keyed by id, see 2.2
export const DEVICE_ORDER = ['iphone','android','ipad','macbook','browser'];
export function buildDevice(id, opts = {}) => DeviceInstance;   // synchronous
```

`opts`: `{ colorId?: string, screenTexture?: THREE.Texture|null, urlText?: string }`. Missing `colorId` uses `DEVICES[id].defaultColor`. Unknown `id` throws `Error('Unknown device: ' + id)`.

```ts
DeviceInstance = {
  id: string,
  group: THREE.Group,            // root; add to scene as is
  screenMesh: THREE.Mesh,        // the display surface
  setScreenTexture(tex: THREE.Texture|null): void,  // assigns material.map, sets needsUpdate; null shows #0B0B0C
  setColor(colorId: string): void,                  // mutates existing materials in place, no rebuild
  setGlare(on: boolean): void,                      // toggles the glare overlay mesh; default off
  setUrlText?(text: string): void,                  // browser only
  framePoints: THREE.Vector3[],  // convex-hull-ish points in group-local space used for camera framing
  boundsSize: THREE.Vector3,     // size of the group's Box3
  groundShadow: null | { width: number, depth: number, radius: number, y: number, z: number },
  dispose(): void                // disposes all geometries, materials and textures the device created
}
```

### 2.2 Conventions (MUST)

1. Units are mm. `group`'s bounding box is centred on the origin (tolerance 0.5 mm). The builder finishes by measuring `Box3` and offsetting an inner group.
2. Slab devices (iphone, android, ipad, browser) are built **portrait/upright**: width on X, height on Y, thickness on Z, screen facing +Z, device top at +Y. MacBook: base lies in the XZ plane (front edge at +Z), lid rises along +Y tilted back, screen normal is `(0, sin12deg, cos12deg)`.
3. `screenMesh` geometry lies in a plane with UVs spanning exactly 0..1 over the screen rect: `u=0` screen left, `u=1` right, `v=1` top, `v=0` bottom, as seen by a viewer facing the screen. A standard `CanvasTexture` (`flipY` true) therefore shows the canvas upright with canvas top at device top.
4. `screenMesh.material` is `MeshBasicMaterial({ map, toneMapped:false, color:0xffffff })`. No lighting, no fog, no transparency. This is the colour-accuracy guarantee. The device never changes texture settings and never disposes the screen texture; the app owns it.
5. Rounded screen corners are **geometry**, not alpha: `ShapeGeometry(roundedRectShape(...), 24)` with UVs rewritten to `((x - cx)/w + 0.5, (y - cy)/h + 0.5)`. MSAA gives crisp corners at any export size.
6. Landscape is not the device's concern. The app rotates `orientGroup` and pre-rotates the texture content (section 5.4).
7. Nothing casts or receives shadow-map shadows. No brand logos or wordmarks anywhere on the geometry.
8. `framePoints`: slab devices return the 8 corners of the bounding box; MacBook returns 8 base corners + 4 lid outer corners (after lid tilt), all after centring.
9. `groundShadow` is `null` for slab devices. MacBook returns the base footprint: `{ width:312.6, depth:221.2, radius:11, y:<base bottom y after centring>, z:<base centre z after centring> }`.
10. All materials are created per instance (no module-level singletons) so `dispose()` is safe.
11. Layering offsets above the front glass, along the screen normal, to avoid z-fighting: black glass +0.02, screen +0.05, island/notch/punch-hole +0.08, glare +0.10. B guarantees tight near/far planes (section 5.3).

### 2.3 `DEVICES` metadata (canonical; A ships this verbatim, B may copy into the stub)

```js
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
```

Screen pixel aspect is always `screen.px.w / screen.px.h` (it matches `screen.width / screen.height` within 0.1%). For devices with `supportsLandscape:false` the screen is natively wider than tall and `defaultOrientation:'landscape'` is informational only: `orientGroup` stays at 0.

### 2.4 Stub (`devices.stub.js`, B)

Same exports. `buildDevice` returns a `RoundedBoxGeometry(body.width, body.height, body.depth, 4, min(radius, depth/2))` in grey `MeshStandardMaterial`, a rectangular screen plane with correct UVs at `z = depth/2 + 0.05` (for macbook: one slab 312.6 x 217 standing upright, good enough), working `setScreenTexture`, no-op `setColor/setGlare`, 8-corner `framePoints`, `groundShadow:null`.

---

## 3. Device recipes (stream A)

### 3.1 Shared helpers (private to `devices.js`)

```js
roundedRectShape(w, h, r, cx = 0, cy = 0)   // r: number or [tl,tr,br,bl]; centred at (cx,cy); THREE.Shape using absarc per corner; r=0 gives a sharp corner
slabGeometry(w, h, depth, r, bevel)         // ExtrudeGeometry, final outer size exactly w x h x depth, centred on origin
```

`slabGeometry` detail (the common pitfall): `bevelSize` grows the outline outward and `bevelThickness` adds to both ends. So extrude `roundedRectShape(w - 2*bevel, h - 2*bevel, r - bevel)` with `{ depth: depth - 2*bevel, bevelEnabled:true, bevelThickness:bevel, bevelSize:bevel, bevelSegments:6, curveSegments:32 }`, then `translate(0, 0, -(depth - 2*bevel)/2)`. The flat front cap outline is then `(w - 2*bevel) x (h - 2*bevel)` with radius `r - bevel`; this is the "cap" referred to below.

Shared materials (create per instance):

| Name | Type and params |
|---|---|
| `blackGlass` | `MeshPhysicalMaterial({ color:'#050506', metalness:0, roughness:0.08, clearcoat:1, clearcoatRoughness:0.04, envMapIntensity:0.9 })` |
| `lensGlass` | `MeshPhysicalMaterial({ color:'#06070B', metalness:0, roughness:0.04, clearcoat:1, clearcoatRoughness:0.02, envMapIntensity:1.4 })` |
| `pureBlack` | `MeshBasicMaterial({ color:'#000000', toneMapped:false })` for Dynamic Island, notch, punch-hole |
| `glare` | `MeshBasicMaterial({ map: glareTex, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false })` |

`glareTex`: 256 x 256 canvas, linear gradient from top-left to bottom-right: white alpha 0.14 at 0.0, alpha 0.05 at 0.38, alpha 0 at 0.42, alpha 0 at 1.0 (a soft diagonal sheen with a defined edge). `colorSpace = SRGBColorSpace`. The glare mesh reuses the screen geometry, sits at +0.10, `visible=false` by default.

Frame metal template: `MeshPhysicalMaterial({ color, metalness:1, roughness, envMapIntensity:1.0 })`.
Back glass template: `MeshPhysicalMaterial({ color, metalness:0, roughness, clearcoat, clearcoatRoughness:0.45 })`.
`setColor` copies `color` (and roughness where listed) into the existing material instances.

### 3.2 iPhone (Pro style)

Body: `slabGeometry(71.5, 149.6, 8.25, 12.7, 0.9)` with frame metal. Cap is 69.7 x 147.8, radius 11.8. The 0.9 bevel reads as the titanium rim from the front.

| Part | Geometry | Position | Material |
|---|---|---|---|
| Front glass | `ShapeGeometry(roundedRectShape(69.7,147.8,11.8))` | z = 4.125 + 0.02 | `blackGlass` |
| Screen | rounded rect 66.6 x 144.8, r 10.3 | z = 4.125 + 0.05, centred | screen material |
| Dynamic Island | rounded rect 20.7 x 6.1, r 3.05 | centre (0, 67.35), z = +0.08 | `pureBlack` |
| Island lens glint | circle r 1.1 | centre (6.3, 67.35), z = +0.085 | `MeshBasicMaterial('#0B0D18', toneMapped:false)` |
| Back glass | same outline as front glass, facing -Z | z = -4.125 - 0.02 | back glass |
| Camera plateau | extrude rounded rect 37.0 x 38.5, r 10.5, depth 1.5, bevel 0.5 (use `slabGeometry`) | centre x = +13.85, y = +52.15, rear face at z = -4.125 - 1.5 | back glass with roughness 0.18, clearcoat 1 |
| Lens x3 | ring: `CylinderGeometry(7.7,7.7,1.3,48)` rotated so axis is Z; glass disc r 6.5 on its rear face; inner disc r 3.2 `#0A0F1E`; iris disc r 1.5 `#1B2238` (each 0.02 further back) | plateau-local (seen from behind, u right, v up): (-8.6,+9.0), (-8.6,-9.0), (+8.6,0). Device x = 13.85 - u, y = 52.15 + v | ring: frame metal with roughness 0.22; discs: `lensGlass`, basic colours for inner discs |
| Flash | disc r 2.6, `#F3EBD3` emissive-free standard material roughness 0.5 | plateau-local (+9.4,+12.2), flush with plateau face | |
| LiDAR | disc r 2.4, `lensGlass` | plateau-local (+9.4,-12.2) | |
| Side buttons | `RoundedBoxGeometry(1.0, len, 2.9, 3, 0.45)` centred at x = +-(35.75 + 0.15), z = 0 | left (-X): action y=+45.0 len 5.0; volume up y=+32.5 len 9.6; volume down y=+20.5 len 9.6. Right (+X): power y=+30.0 len 16.5 | frame metal |
| Camera control | same box, len 15.0, x = +(35.75 - 0.35) so it protrudes 0.15 | y = -22.0 | `blackGlass` with roughness 0.2 |
| USB-C port | rounded rect 8.3 x 2.6, r 1.3, facing -Y | (0, -74.8 - 0.02, 0) | `MeshBasicMaterial('#0A0A0A')` |

Seen from behind, the camera plateau sits top-left, which is +X in device coordinates. Do not mirror it.

Colours:

| id | frame color / roughness | back glass color / roughness / clearcoat |
|---|---|---|
| black-titanium | `#3A3A3C` / 0.36 | `#232325` / 0.58 / 0.25 |
| natural | `#B5AFA6` / 0.36 | `#C6C0B6` / 0.58 / 0.25 |
| white | `#E3E1DB` / 0.34 | `#F2F1EC` / 0.55 / 0.30 |
| desert | `#C4A48C` / 0.36 | `#D8C0AD` / 0.58 / 0.25 |

### 3.3 Android (generic flagship)

Body: `slabGeometry(70.0, 147.7, 7.8, 9.0, 1.0)`. Cap 68.0 x 145.7, r 8.0.

- Front glass on cap at +0.02, `blackGlass`. Screen 66.6 x 144.3, r 7.3 at +0.05 (black border 0.7: visibly slimmer than the iPhone's 1.55).
- Punch-hole: circle r 1.7 at (0, 67.75), +0.08, `pureBlack`; inner glint circle r 0.6 `#10131C` at +0.085.
- Back glass: cap outline at z = -3.9 - 0.02.
- Cameras: three separate rings, no plateau. Each ring `CylinderGeometry(6.0,6.0,1.2,48)` axis Z, rear face 1.2 proud of the back; glass disc r 5.0, inner r 2.6 `#0A0F1E`, iris r 1.2 `#1B2238`. Centres x = +22.0, y = +56.0, +41.0, +26.0. Flash disc r 1.8 at (+9.5, +56.0) flush.
- Buttons on +X only: volume y=+30 len 20; power y=+8 len 10. Same box recipe, x = +(35.0 + 0.15), depth 2.6.
- USB-C port as iPhone at y = -73.85.

| id | frame color / roughness | back color / roughness / clearcoat |
|---|---|---|
| graphite | `#3A3B3E` / 0.30 | `#2B2C2F` / 0.50 / 0.35 |
| silver | `#D5D6D8` / 0.28 | `#E6E6E4` / 0.50 / 0.35 |
| sage | `#A9B3A4` / 0.30 | `#B9C4B4` / 0.50 / 0.35 |

### 3.4 iPad (Pro style)

Body: `slabGeometry(177.5, 249.7, 5.3, 12.0, 0.6)`. Cap 176.3 x 248.5, r 11.4. One aluminium material for frame and back: metalness 1, roughness 0.42, envMapIntensity 0.9; colours `#2E2E30` (space-black), `#DADBDD` (silver).

- Front glass on cap at +0.02; screen 160.5 x 232.8, r 3.5 at +0.05. Uniform black bezel 7.9.
- Front camera: circle r 0.8 `#0B0D18` at (+84.2, 0), +0.08. It sits on the long +X edge so it lands at the top in landscape.
- Back camera: plateau `slabGeometry(22, 22, 1.0, 6, 0.4)` at x = +69.75, y = +105.85 (8 mm in from the top-left corner seen from behind); one lens ring r 5.6 height 0.9 at plateau-local (-3.5, +3.5); flash disc r 1.6 at (+5.0, +5.0); LiDAR disc r 2.6 at (+3.5, -4.0). Plateau material: body aluminium with roughness 0.3.
- Buttons: top button on +Y edge near +X: `RoundedBoxGeometry(11, 0.9, 2.2, 3, 0.4)` at (+68, 124.85 + 0.15, 0). Volume pair on +X edge: two boxes `(0.9, 9, 2.2)` at y = +102 and y = +91.

### 3.5 MacBook (Pro 14 style)

Build in a working frame (deck surface at y = 0, hinge edge at z = -110.6, front edge at z = +110.6), then centre.

Body aluminium: metalness 1, roughness 0.42 (space-black `#2B2C2E`, envMapIntensity 0.8) or roughness 0.38 (silver `#D3D4D6`, envMapIntensity 1.0).

**Base**: `slabGeometry(312.6, 221.2, 11.5, 11, 1.2)` then `rotateX(-PI/2)` and translate so the top face is y = 0. (After the rotation the shape's Y maps to -Z.)

**Deck details** (all planes facing +Y at tiny offsets):

| Part | Size and position (x across, z from hinge edge) | Material |
|---|---|---|
| Keyboard well | rounded rect 274.4 x 112.0, r 4.0; spans z 13.0 to 125.0 from the hinge edge; y = +0.02 | `MeshStandardMaterial('#151517', roughness 0.85)` |
| Keys | see layout below; each key `ExtrudeGeometry(roundedRectShape(kw, kd, 1.6), { depth:0.5, bevelEnabled:true, bevelThickness:0.15, bevelSize:0.15, bevelSegments:2, curveSegments:4 })`, top at y = +0.75; merge all into one mesh with `mergeGeometries` | `MeshStandardMaterial('#0E0E10', roughness 0.62)` |
| Trackpad | rounded rect 130 x 82, r 3.0; spans z 132.0 to 214.0 from hinge edge; y = +0.02 | body aluminium clone with roughness 0.30 and colour multiplied by 0.95 |
| Trackpad groove | same outline scaled to 130.6 x 82.6 at y = +0.01 | body colour multiplied by 0.6, basic-ish standard material |
| Lid scoop | rounded rect 70 x 2.2, r 1.1 at the front edge centre (z = 219.5 from hinge edge), y = +0.02 | body colour multiplied by 0.7 |

Key layout: pitch 18.7 (x) and 18.2 (z). A key of width `u` units has cap size `(u*18.7 - 2.3) x 15.9`. Rows are centred in the well with 1.9 margin; six rows from hinge to front. Widths in units, left to right (each row totals 14.5u):

```
R0: 1.5, 1,1,1,1,1,1,1,1,1,1,1,1, 1
R1: 1,1,1,1,1,1,1,1,1,1,1,1,1, 1.5
R2: 1.5, 1,1,1,1,1,1,1,1,1,1,1,1,1
R3: 1.75, 1,1,1,1,1,1,1,1,1,1,1, 1.75
R4: 2.25, 1,1,1,1,1,1,1,1,1,1, 2.25
R5: 1,1,1,1.25, 5, 1.25,1, then arrow cluster 3u: left (1u, half depth, front half), up and down (1u, each half depth, stacked), right (1u, half depth, front half)
```

Half-depth keys have cap depth 6.9. No legends.

**Hinge**: `CylinderGeometry(3.4, 3.4, 262, 32)` axis along X at (0, +0.4, hinge edge + 3.2), material `MeshStandardMaterial('#0C0C0D', roughness 0.5, metalness 0.3)`.

**Lid** (own group, pivot at its bottom edge, placed at y = +1.6, z = hinge edge + 4.2, `rotation.x = -12deg`):

- Shell: `slabGeometry(312.6, 217.0, 3.6, 7.5, 0.8)`, translated so the bottom edge is at local y = 0 and the inner (screen-side) face is at local z = +1.8. Body aluminium.
- Inner glass: `ShapeGeometry(roundedRectShape(311.0, 215.4, 6.7))` at +0.02, `blackGlass`.
- Screen: 302.4 x 196.4, radii `[2.6, 2.6, 0, 0]`, centred on X, top edge 4.2 below the glass top edge (so the chin is 14.8). At +0.05.
- Notch: `roundedRectShape(37.0, 6.7, [0, 0, 1.6, 1.6])`, top edge 0.3 above the screen top edge, centred on X, at +0.08, `pureBlack`. Camera dot r 0.9 `#0B0D18` at notch centre, +0.085.
- Glare mesh over the screen at +0.10.

`boundsSize` is roughly (312.6, 225, 267). The tricky parts: the rotateX sign for the base, keeping the lid bottom hidden behind the hinge cylinder (tune the pivot by up to 1.5 mm if a gap shows), and centring last.

### 3.6 Browser window

- Slab: `slabGeometry(320, 213, 2.0, 3.0, 0.3)`, `MeshStandardMaterial({ roughness:0.6, metalness:0 })`, colour `#E4E4E7` (light) or `#1E1E21` (dark).
- Screen (page content): 320 x 200, radii `[0,0,3,3]`, centre (0, -6.5), z = 1.0 + 0.05.
- Chrome bar: plane 320 x 13 with shape radii `[3,3,0,0]`, centre (0, +100), z = 1.0 + 0.05, `MeshBasicMaterial({ map: chromeTex, toneMapped:false })`. The screen and bar tile exactly with no gap.
- `chromeTex`: canvas 4096 x 166 (12.8 px per mm), `SRGBColorSpace`, mipmaps on, anisotropy 8. Draw:
  - Fill: light `#ECECEE`, dark `#2A2A2E`. Bottom hairline 1.5 px: light `#D5D5D8`, dark `#1A1A1C`.
  - Traffic lights: circles r 1.5 mm at x = 6.5, 11.9, 17.3 mm from the left, vertically centred: `#FF5F57`, `#FEBC2E`, `#28C840`.
  - Back/forward chevrons at x = 28 and 35 mm, stroke 0.35 mm, light `#9A9AA0`, dark `#6E6E73`.
  - URL pill: 150 x 7.2 mm, r 3.6, centred; fill light `#FFFFFF`, dark `#1C1C1F`. Padlock glyph (simple rect + arc) 2.2 mm high at pill left + 5 mm. Text centred in pill: `urlText` (default `yourproduct.com`), 3.0 mm tall, weight 500, `-apple-system, "Segoe UI", system-ui, sans-serif`; light `#3A3A3D`, dark `#D0D0D4`.
- `setUrlText(text)` redraws the canvas and sets `needsUpdate`. `setColor` redraws too.
- Glare mesh covers the screen only.

---

## 4. Renderer, lighting, tone mapping (stream B, `stage.js`)

```js
renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias:true, alpha:true, premultipliedAlpha:true, powerPreference:'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;   // keeps body hues honest; screen and chrome opt out via toneMapped:false
renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x000000, 0);               // never set scene.background
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.85;
```

- `keyLight`: `DirectionalLight(0xffffff, 1.5)`. After every fit: `position = camPos + right*(-0.55*d) + up*(0.85*d)`, target at the fit target.
- `rimLight`: `DirectionalLight(0xffffff, 0.7)`. `position = target + forward*(0.8*d) + right*(0.9*d) + up*(0.4*d)` (behind the device, opposite side to the key) to catch the frame edge.
- No shadow maps. No ambient light (the environment is the fill).
- Screen texture: `new THREE.CanvasTexture(canvas)`; `colorSpace = SRGBColorSpace`; `generateMipmaps = true`; `minFilter = LinearMipmapLinearFilter`; `magFilter = LinearFilter`; `anisotropy = renderer.capabilities.getMaxAnisotropy()`.
- Handle `webglcontextlost` (preventDefault, show toast "Graphics context lost. Reloading the preview.") and `webglcontextrestored` (rebuild environment, re-upload textures, render).

### 4.1 Render loop (on demand)

`invalidate()` sets a dirty flag and schedules one `requestAnimationFrame` if none is pending. The frame callback: advance tween (if any), `controls.update()` (if orbit active or damping), fit camera, `renderer.render`, redraw the shadow layer, then reschedule only while a tween is running or `controls.update()` returned true. When idle there are zero scheduled frames. Expose a counter `stage.frameCount` for the acceptance test.

### 4.2 Shadows

**Drop shadow** (devices with `shadow:'drop'`), drawn on a 2D canvas from the GL canvas alpha. Lengths are fractions of `M = min(frameW, frameH)` in output pixels.

```js
export const SHADOWS = {
  soft:     [ { dy:0.006, blur:0.012, a:0.22 }, { dy:0.030, blur:0.060, a:0.26 } ],
  contact:  [ { dy:0.003, blur:0.008, a:0.28 }, { dy:0.012, blur:0.030, a:0.22 } ],
  dramatic: [ { dy:0.008, blur:0.016, a:0.20 }, { dy:0.070, blur:0.110, a:0.38 } ]
};
// drawShadow(ctx, src, layers, intensity, M): ctx is any 2D canvas with the same aspect as src
for (const L of layers) {
  ctx.save();
  ctx.shadowColor = `rgba(10,12,20,${Math.min(1, L.a * intensity)})`;
  ctx.shadowBlur = L.blur * Mctx;            // Mctx = M scaled to this ctx's pixel size
  ctx.shadowOffsetX = OFF;                   // OFF = 2 * ctx.canvas.width
  ctx.shadowOffsetY = L.dy * Mctx;
  ctx.drawImage(src, -OFF, 0, ctx.canvas.width, ctx.canvas.height);   // image lands off-canvas, only its shadow is visible
  ctx.restore();
}
```

`shadowOffset*` and `shadowBlur` ignore the canvas transform, so always pass pixel values. Preview: clear `#shadow` and call `drawShadow` straight after `renderer.render` in the same task (so `preserveDrawingBuffer` stays false). During orbit drag or a tween, draw the shadow layer at 0.25 x backing scale, and at 0.5 x when settled. If a start-up self-test (draw a 64 px opaque square off-canvas, read one shadow pixel) finds no shadow, fall back to: draw `src` on a temp canvas, then draw that temp canvas normally with the shadow props set, then `destination-out` the temp canvas to remove the image copy.

**Ground shadow** (MacBook): a plane in `orientGroup` at `(0, groundShadow.y - 0.3, groundShadow.z)`, rotated to face +Y, size `(width/0.6, depth/0.6)`. Texture: 512 x 512 canvas, black rounded rect covering the central 60% (radius scaled from `groundShadow.radius`) drawn with `shadowBlur 46`, plus a second tighter pass with `shadowBlur 12` at alpha 0.5. Material `MeshBasicMaterial({ map, transparent:true, opacity:0.42*intensity, depthWrite:false, toneMapped:false, color:0x0A0C14 })`. No drop layers for `shadow:'ground'` devices. When the shadow is on, add the plane's 4 corners (inset to 80% of its size) to the framing points.

Shadow toggle off hides both kinds. Intensity slider range 0 to 1.5, default 1.0.

---

## 5. Views, framing, transitions, orientation

### 5.1 Presets (`views.js`)

Camera position for target `T`, distance `d`: `T + d * (sin(az)*cos(el), sin(el), cos(az)*cos(el))`, looking at `T`, up = +Y. Positive `az` moves the camera to the viewer's right. `rx` goes on `poseGroup`, `roll` on `rollGroup` (positive is counter-clockwise).

```js
export const VIEW_ORDER = ['front','tilt-left','tilt-right','isometric','hero','flat','free'];
```

`viewSet: 'slab'` (iphone, android, ipad, browser):

| id | Label | rx | az | el | roll | fov | shadow | min padding |
|---|---|---|---|---|---|---|---|---|
| front | Front | 0 | 0 | 0 | 0 | 22 | soft | 0.10 |
| tilt-left | Angled left | 0 | -26 | 8 | -3 | 22 | soft | 0.10 |
| tilt-right | Angled right | 0 | 26 | 8 | 3 | 22 | soft | 0.10 |
| isometric | Isometric | -90 | 45 | 35.26 | 0 | 10 | contact | 0.10 |
| hero | Floating | 0 | -32 | 12 | -8 | 24 | dramatic | 0.14 |
| flat | Flat lay | -90 | -18 | 58 | 0 | 22 | contact | 0.10 |

`viewSet: 'laptop'` (macbook; `rx` and `roll` always 0, shadow is the ground plane):

| id | Label | az | el | fov | ground opacity factor | min padding |
|---|---|---|---|---|---|---|
| front | Front | 0 | 5 | 22 | 1.0 | 0.10 |
| tilt-left | Angled left | -28 | 12 | 22 | 1.0 | 0.10 |
| tilt-right | Angled right | 28 | 12 | 22 | 1.0 | 0.10 |
| isometric | Isometric | 45 | 30 | 10 | 1.0 | 0.10 |
| hero | Floating | -36 | 16 | 24 | 1.3 | 0.12 |
| flat | Flat lay | -20 | 50 | 22 | 1.0 | 0.10 |

`free` ("Free orbit") has no row: it keeps the current pose, roll, fov and shadow preset and lets the user orbit. "Angled left" is the loved hero and is the default view for phones and iPad.

### 5.2 Orbit

`OrbitControls` drives a **proxy** `PerspectiveCamera` (never rendered) sitting 1 unit from the origin; the real camera is placed by the framing routine from the proxy's angles. Settings: `enableZoom=false`, `enablePan=false`, `enableDamping=true`, `dampingFactor=0.08`, `rotateSpeed=0.7`, polar limits giving `el` in [-80, 80] (laptop: [-4, 85]). Each frame: `az = atan2(p.x, p.z)`, `el = asin(p.y / |p|)`. On the controls `start` event, set the view to `free` (chip highlights "Free orbit"). Applying a preset writes the proxy position from the preset angles. "Reset view" re-applies the last non-free preset. Double-click on the canvas does the same.

### 5.3 Framing (runs every rendered frame; cheap)

Inputs: world-space points `P` (device `framePoints` through `group.localToWorld`, plus ground-shadow corners), camera basis from (`az`, `el`), frame pixel size `(fw, fh)`, padding `p` = max(user padding, view min padding), `fov` (vertical, for the frame).

```
padPx = p * min(fw, fh)
ty = tan(fov/2) * (1 - 2*padPx/fh)
tx = tan(fov/2) * (fw/fh) * (1 - 2*padPx/fw)
T = centroid of P's bounding box
repeat 4 times:
  for each point q = P_i - T:  a = q.right, b = q.up, c = q.forward      // forward points away from the camera
  d = max_i( max(|a|/tx, |b|/ty) - c )
  project all points with the camera at T - forward*d; get the bounding rect centre (cx, cy) in tangent units (a/(d+c), b/(d+c))
  T += right * cx * d + up * cy * d
camera.position = T - forward*d ; camera.lookAt(T)
R = max |P_i - T| ; camera.near = max(1, d - 1.3*R) ; camera.far = d + 1.3*R
```

The GL canvas is stage-sized, with the frame centred in it, so the rendered camera uses `aspect = stageW/stageH` and `fovRender = 2*atan(tan(fov/2) * stageH/frameH)`. Export uses `aspect = w/h` and `fov` directly. Both give the identical composition inside the frame.

**Frame size.** Output canvas formats:

| id | Label | Size rule |
|---|---|---|
| auto | Auto (tight) | Aspect follows the device silhouette in the current view; long edge = 1600 x scale |
| 16:9 | 16:9 slide | 1920 x 1080 at 1x |
| 4:3 | 4:3 slide | 1600 x 1200 at 1x |
| 1:1 | Square | 1600 x 1600 at 1x |
| 9:16 | Story | 1080 x 1920 at 1x |
| appstore-iphone | App Store iPhone 6.9" | exactly 1320 x 2868, scale control disabled |
| appstore-ipad | App Store iPad 13" | exactly 2064 x 2752, scale control disabled |

Scale: 1x, 2x, 4x. Auto aspect: start with A = 1; twice: fit, measure the projected silhouette rect (bw, bh) in frame pixels, set `A = (bw + 2*pad) / (bh + 2*pad)` with `pad = p * min(bw, bh) / (1 - 2p)`; clamp A to [0.45, 2.4]. Recompute Auto aspect when device, orientation, view preset, padding or shadow toggle changes and on orbit `end`, not on every orbit frame. The preview frame rect is the largest rect of aspect A inside the stage minus a 32 px margin. Padding slider: 0.04 to 0.25, default 0.10.

### 5.4 Orientation (landscape)

Orientation is its own state (`'portrait' | 'landscape'`), independent of the view, so every preset works in both. It is only available when `supportsLandscape`. `setView('landscape')` in the test hook is an alias for orientation landscape + view front.

- Landscape sets `orientGroup.rotation.z = +PI/2`: device top moves to the viewer's left (Dynamic Island on the left).
- The texture canvas always has native portrait pixel dimensions `(px.w*k, px.h*k)`. For landscape, compose the content in a virtual canvas of `(px.h*k) x (px.w*k)` and draw it pre-rotated: `ctx.translate(canvas.width, 0); ctx.rotate(Math.PI/2);` then draw the landscape composition at (0,0). After the device's counter-clockwise turn the content is upright.
- Auto-orientation: when an image loads on a device that supports landscape, pick the orientation whose screen aspect is closer to the image aspect. A manual toggle afterwards is respected until the next image load.

### 5.5 Transitions

A single tween object interpolates `{ az, el, roll, rx, fov, orientAngle, frameAspect, padding }` over 600 ms with `easeInOutCubic`; `az` takes the shortest angular path. A new request mid-flight starts from the current interpolated values. Orientation changes swap the texture at tween start. Device changes do not tween geometry: swap the device, then cross-fade the two canvases with a 160 ms CSS opacity dip while the frame aspect tweens. `prefers-reduced-motion` or `{ animate:false }` applies the end state immediately.

---

## 6. Screenshot texture and demo content (`screen.js`, `demo.js`)

### 6.1 `screen.js`

```js
export function composeScreenCanvas({ source, device, orientation, fit, maxTextureSize }) => { canvas, mismatch, imageAspect, screenAspect }
// source: ImageBitmap | HTMLCanvasElement (demo). device: DEVICES entry. fit: 'fill' | 'fit'.
```

- Logical target `(lw, lh)` = `(px.w, px.h)` in portrait or for non-rotating devices, `(px.h, px.w)` in landscape.
- Resolution factor `k = clamp(max(sw/lw, sh/lh), 1, min(8192, maxTextureSize) / max(lw, lh))`. Never below native, higher when the upload has more pixels.
- `fill`: cover and centre-crop. `fit`: contain; letterbox colour is the source's top-left pixel (falls back to `#000000` if alpha < 255).
- `imageSmoothingQuality = 'high'`.
- `mismatch = |imageAspect / screenAspect - 1|`. The UI warns when `mismatch > 0.03`.
- Decode uploads with `createImageBitmap(blob, { imageOrientation:'from-image' })`. Accept `image/png`, `image/jpeg`, `image/webp`; reject others with a toast. The canvas is sRGB, so wide-gamut images are converted to sRGB on draw; that is intended.
- The app disposes the previous `CanvasTexture` after assigning the new one.

### 6.2 Demo screenshots

`makeDemoCanvas(kind, lw, lh) => HTMLCanvasElement` drawn at the logical target size, so it always matches the screen exactly (no warning). Regenerated on device or orientation change while no user image is loaded. A fictional colour palette app called "Palette". All text uses the system font stack. All sizes derive from `s = lw / 100`.

Palette (used for swatches): Clay `#C8553D`, Ochre `#E0A458`, Oat `#EFE6D5`, Moss `#6B8F71`, Fjord `#2F5D7C`, Dusk `#3C3A52`, Blush `#E8B4A6`, Slate `#59626B`. Surfaces: background `#F7F6F3`, card `#FFFFFF`, text `#1B1C1E`, secondary text `#74777C`, hairline `#E6E4DF`.

- **phone portrait**: status bar (time "9:41" left, battery glyph right, clear of the island zone); large title "Autumn palette" and subtitle "8 colours"; hero card with a 4 x 2 swatch grid, rounded 5s corners; below, three list rows (round swatch, name, hex code in monospace, chevron); bottom tab bar with four simple icons, first active in Clay; home indicator pill.
- **phone landscape**: swatch grid on the left 58%, list rows on the right, no tab bar.
- **tablet** (both orientations) and **laptop**: left sidebar 22% (app name, five nav items, one active), main area with title, a row of 8 tall swatches, and two cards below (a "Contrast" card with two overlapping colour chips and a "Recently used" list). Laptop adds a 1.3% high translucent menu-bar strip at the very top so the notch sits over it.
- **browser**: a landing page: nav row (wordmark "Palette", three links, a dark pill button "Get started"), headline "Colour, organised." at 5.2s, one-line subhead, and a wide rounded panel containing the 8 swatches as overlapping tall cards.

---

## 7. UI (`index.html`, `app.js`)

### 7.1 Layout

- Desktop (>= 860 px): CSS grid, left sidebar 328 px fixed, main stage fills the rest, full viewport height. Sidebar scrolls independently; the export block is sticky at the bottom of the sidebar.
- Narrow (< 860 px): stage on top at `56vh` (min 320 px), panels stacked below in normal page flow. Nothing overflows horizontally at 360 px width.
- Whole-window drag-over shows a full-page overlay with a dashed 2 px accent border and the text "Drop to place on screen".

### 7.2 Design tokens

```css
:root {
  --bg:#F4F3F0; --panel:#FBFAF8; --stage:#ECEBE7; --line:#E2E0DB; --line-strong:#CFCCC5;
  --text:#1B1C1E; --text-2:#6B6E73; --accent:#2F6B55; --accent-weak:#E3EEE9; --danger:#B4452F;
  --radius:10px; --radius-sm:6px;
  --font:-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, "Helvetica Neue", Arial, sans-serif;
}
@media (prefers-color-scheme: dark) { :root {
  --bg:#17181A; --panel:#1E1F22; --stage:#121315; --line:#2C2E32; --line-strong:#3A3D42;
  --text:#EDEDEE; --text-2:#9A9DA3; --accent:#6FB79C; --accent-weak:#22332D; } }
```

Type: 13 px base, 11 px uppercase section labels with 0.06em tracking in `--text-2`, 600 weight for titles. Controls are 32 px high. Selected state: 1.5 px `--accent` border and `--accent-weak` fill. Focus ring: 2 px `--accent` outline with 2 px offset. Transitions 120 ms. No drop shadows on UI chrome except the toast. Checkerboard for transparent frames: 10 px squares, `#F6F6F4` and `#E9E9E6` (dark scheme: `#232427` and `#1B1C1F`).

### 7.3 Components, top to bottom in the sidebar

| # | Section label | Component | Behaviour |
|---|---|---|---|
| 0 | (header) | Title "Frame" + tagline "Device mockups from your screenshots" | |
| 1 | Screenshot | Dropzone (96 px high, dashed border). Text: "Drop a screenshot here" / "or click to browse. You can also paste with Cmd+V" (show "Ctrl+V" off macOS). After load: 40 px thumbnail, file name, pixel size, "Replace" and "Remove" buttons. | Click opens file input. `paste` on `window` reads image items. Whole-window drop accepted. "Remove" returns to the demo. |
| 1b | | Aspect notice (only when mismatch > 3%): "This image is {a} but the screen is {b}." + buttons "Fill" / "Fit", and when another device fits within 3%: "Switch to {label}". | Ratios shown as rounded decimals to 2 places with ":1", for example "1.78:1". |
| 2 | Device | 5 cards in a 3 + 2 grid, each a 56 px inline-SVG outline icon and label. | `aria-pressed`. Switching keeps the image, resets colour and view to the device defaults, re-runs auto-orientation. |
| 3 | Colour | Round 24 px swatches with `title` and `aria-label` = colour label. | |
| 3b | Address | Text input, browser device only, default "yourproduct.com", max 40 chars. | Calls `setUrlText`, debounced 150 ms. |
| 4 | View | Chips in `VIEW_ORDER` with the labels from 5.1, plus a "Reset view" text button. | |
| 4b | Orientation | Segmented control "Portrait" / "Landscape"; hidden when `supportsLandscape` is false. | |
| 5 | Screen | Segmented "Fill" / "Fit"; checkbox "Screen glare" with hint "Adds a soft highlight. Leave off for exact colours." | Default Fill, glare off. |
| 6 | Background | Segmented "Transparent" / "Colour" / "Gradient". Colour: `<input type="color">` + 6 preset swatches (`#FFFFFF`, `#F4F3F0`, `#E7E3DA`, `#1B1C1E`, `#2F5D7C`, `#C8553D`). Gradient: 6 preset tiles. | Default Transparent. |
| 7 | Shadow | Toggle "Shadow" + range "Strength" (0 to 150, default 100). | |
| 8 | Layout | Select "Canvas" (formats from 5.3); range "Padding" (4 to 25%, default 10). | |
| 9 | Export | Segmented "1x" / "2x" / "4x" (default 2x); read-only size line "3200 x 2104 px"; primary button "Download PNG"; secondary "Copy image". | Buttons show a spinner state "Rendering" while busy and are disabled until done. |

Gradient presets (CSS angle, two stops): Mist 160deg `#F4F3F0` to `#D9DEE2`; Sand 160deg `#F3E9DA` to `#E2C9A8`; Fjord 160deg `#DCE8EE` to `#8FB0C4`; Moss 160deg `#E4ECE3` to `#9DB8A0`; Clay 160deg `#F3D9CF` to `#D98C73`; Night 160deg `#2B2E36` to `#121316`.

Stage overlays: bottom-left size badge ("3200 x 2104 px"), bottom-right hint "Drag to orbit" (fades out after the first orbit). Toasts appear bottom-centre for 2.6 s.

Toast copy: "Copied to clipboard" / "Saved {filename}" / "Copy is not available here. Use Download instead." / "That file type is not supported. Use PNG, JPG or WebP." / "Export size reduced to {w} x {h} px to fit this device."

Shortcuts: Cmd/Ctrl+V paste, Cmd/Ctrl+S download, Cmd/Ctrl+Shift+C copy, keys 1 to 6 select view presets, R resets the view. Ignore shortcuts while a text input has focus.

### 7.4 State

```js
state = { deviceId:'iphone', colorId, viewId:'tilt-left', orientation:'portrait', fit:'fill', glare:false,
          background:{ type:'transparent'|'solid'|'gradient', color:'#F4F3F0', gradientId:'mist' },
          shadow:{ on:true, intensity:1 }, format:'auto', scale:2, padding:0.10, urlText:'yourproduct.com',
          image:null /* { bitmap, name, width, height } */ }
```

One `setState(patch, { animate })` function applies changes and calls the minimal update (rebuild device, recompose texture, retarget tween, or just invalidate). Persist everything except `image` to `localStorage` under `frame.v1`, wrapped in try/catch (storage may be unavailable in an embedded frame).

---

## 8. Export pipeline (`export.js`)

```js
export async function renderComposite(w, h) => HTMLCanvasElement    // the single source of truth
export async function downloadPNG() ; export async function copyPNG()
```

`renderComposite` steps, with steps 2 to 5 in one synchronous block (no `await` between render and `drawImage`):

1. Size guard. `limit = min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), 8192)`; on small touch devices (`navigator.maxTouchPoints > 0 && min(screen.width, screen.height) < 820`) or `navigator.deviceMemory <= 4`, `limit = min(limit, 4096)`. If `max(w, h) > limit`, scale both down proportionally and show the "Export size reduced" toast.
2. Save preview size and pixel ratio. `renderer.setPixelRatio(1); renderer.setSize(w, h, false)`. Set camera `aspect = w/h`, `fov` = frame fov, run the fit with `(fw, fh) = (w, h)`, render. If `gl.drawingBufferWidth !== w` (the browser clamped), halve the size and retry once.
3. Create the output 2D canvas `w x h`. Background: nothing (transparent), `fillRect` solid, or a linear gradient. To match CSS `linear-gradient(θ, a, b)`: `L = |w*sinθ| + |h*cosθ|`, centre `c`, start `c - (sinθ, -cosθ)*L/2`, end `c + (sinθ, -cosθ)*L/2`.
4. Shadow (drop devices, when on): allocate a temp canvas at scale `s = min(1, 1600 / max(w, h))`, call `drawShadow` on it with `Mctx = min(w, h) * s`, then `drawImage(temp, 0, 0, w, h)` with `imageSmoothingQuality='high'`. Blur radii therefore never exceed what a 1600 px canvas needs, and preview and export use the same routine.
5. `out.drawImage(renderer.domElement, 0, 0)`.
6. Restore renderer size, pixel ratio and camera; `invalidate()`.

Download: `canvas.toBlob(cb, 'image/png')`, object URL, hidden `<a download>`. File name `mockup-{deviceId}-{viewId}-{w}x{h}.png`. If the click is blocked by a sandbox (no navigation and no download after 800 ms cannot be detected reliably), always also offer a fallback: when `window.self !== window.top`, show a modal with the image and the text "Right-click the image and choose Save image" alongside triggering the download.

Copy: call `navigator.clipboard.write([ new ClipboardItem({ 'image/png': blobPromise }) ])` **synchronously inside the click handler**, where `blobPromise` is the promise from `renderComposite` + `toBlob`. Safari requires the promise form; Chrome accepts it. On rejection or missing API show the "Copy is not available here" toast.

Transparency pitfalls (MUST):

- Keep `premultipliedAlpha:true` and `alpha:true`; never set `scene.background`; clear alpha 0. Switching to straight alpha produces dark fringes on antialiased edges after `drawImage`.
- 2D canvases store premultiplied pixels; `toBlob` un-premultiplies. Fully opaque pixels (the whole screen) are exact. Semi-transparent edge and shadow pixels may differ by 1/255; acceptable.
- Additive glare over the opaque screen must not lower destination alpha; verify the screen centre alpha is 255 with glare on.
- Do not read the GL canvas in a later task without re-rendering first; the drawing buffer is cleared after compositing.
- PNG output is untagged sRGB, which PowerPoint and Keynote treat as sRGB.

---

## 9. Test hooks and acceptance

### 9.1 `window.__mockup`

```js
window.__mockup = {
  ready: Promise<void>,                 // resolves after the first frame with the demo screenshot is rendered
  setDevice(id): Promise<void>,
  setView(id): Promise<void>,           // 'front' | 'tilt-left' | 'tilt-right' | 'isometric' | 'hero' | 'flat' | 'free' | 'landscape' (alias)
  setOrientation(o): Promise<void>,     // 'portrait' | 'landscape'
  setColor(id): Promise<void>,
  setFit(mode), setGlare(on), setShadow(on, intensity = 1), setPadding(p),
  setBackground(spec),                  // 'transparent' | '#RRGGBB' | { gradient:'mist' }
  setFormat(id, scale = 1),
  setOrbit(azDeg, elDeg),               // switches to free view
  loadImageFromURL(url): Promise<void>, // fetch -> blob -> same path as an upload; data: URLs work
  clearImage(): Promise<void>,
  renderToDataURL(w, h): Promise<string>,   // PNG data URL from renderComposite(w, h), using current settings
  getState(): object,                   // deep copy of state plus { frame:{w,h}, frameCount, mismatch }
  devices: string[], views: string[]
};
```

All hook calls apply with `animate:false` and resolve after the resulting frame has rendered. Invalid ids reject with an `Error`.

### 9.2 Acceptance checklist

Functional (automatable with Playwright, headless Chromium with SwiftShader):

1. `await __mockup.ready` resolves in under 5 s with no console errors and no failed network requests; only `cdn.jsdelivr.net` is contacted.
2. For every device x every preset view, `renderToDataURL(800, 600)` returns a PNG whose centre pixel is opaque and whose four corner pixels have alpha 0 (background transparent, shadow off).
3. Colour accuracy: load a flat `#C8553D` image, view `front`, glare off; a 5 x 5 px sample at the screen centre reads `#C8553D` within 2 per channel, on every device. Repeat with `#FFFFFF` and `#101010`.
4. With glare on, the screen centre alpha is still 255.
5. Shadow on vs off changes pixels just below the device for drop devices; with shadow off and a transparent background the image contains no pixel with alpha between 1 and 40 further than 6 px from the silhouette.
6. Framing: for each device and preset at 1600 x 1200 with padding 0.10, the silhouette bounding box (alpha > 128, shadow off) touches within 3% of the padded rect on at least one axis and never crosses it; its centre is within 1.5% of the image centre.
7. Orientation: iPhone landscape front at 1200 x 800 has a silhouette wider than tall; a test image with a red left half and blue right half shows red on the left.
8. Fit modes: a 1000 x 1000 red image on iPhone shows the mismatch notice; `fill` leaves no letterbox colour on screen; `fit` shows red bands touching the left and right screen edges only.
9. Idle: `getState().frameCount` does not change over 2 s with no input.
10. `renderToDataURL(6400, 4800)` either succeeds or returns a proportionally reduced image; it never throws or loses the context.
11. Solid `#2F5D7C` background: corner pixels read exactly `#2F5D7C`, alpha 255.
12. `?stub` loads and passes checks 1, 2 and 9 without `devices.js` present.

Visual (manual, both colour schemes of the OS):

13. iPhone "Angled left" in Natural: titanium rim catches a highlight along one edge, black border is even, Dynamic Island is crisp, screen corners are smooth at 4x.
14. Camera plateau is top-left when orbiting to the back; lenses show depth; buttons are on the correct sides.
15. MacBook front: notch centred, keyboard reads as individual keys, hinge hides the lid base, ground shadow sits under the base and is not clipped by the frame.
16. Browser: traffic lights round and correctly coloured, URL text sharp at 2x, chrome bar and content meet with no gap.
17. Preview and exported PNG match in composition and shadow softness when overlaid.
18. Sidebar is usable at 1280 x 720; narrow layout stacks at 390 px width with no horizontal scroll.
19. No em-dashes anywhere in the UI; spelling is British ("Colour").

---

## 10. Work split

Exactly two parallel streams. The contract in section 2 is frozen; any change needs both streams to agree.

**Stream A: `devices.js` only.** Sections 2 and 3. Deliverables: `DEVICES`, `DEVICE_ORDER`, `buildDevice` for all five devices, `setColor`, `setGlare`, `setUrlText`, `framePoints`, `groundShadow`, `dispose`. Imports allowed: `three`, `three/addons/geometries/RoundedBoxGeometry.js`, `three/addons/utils/BufferGeometryUtils.js`. A may keep a private scratch page (`dev-devices.html`, not shipped) with a RoomEnvironment and OrbitControls to eyeball each device. Suggested order: helpers, iPhone, Android, iPad, Browser, MacBook. Self-check before hand-off: Box3 centre within 0.5 mm of origin for every device; screen UV corners verified with a labelled test texture ("TL", "TR", "BL", "BR"); `dispose()` leaves `renderer.info.memory.geometries` at the pre-build count.

**Stream B: everything else.** `index.html`, `app.js`, `stage.js`, `views.js`, `screen.js`, `demo.js`, `export.js`, `devices.stub.js`. Sections 1 and 4 to 9. B develops against `?stub` from the first hour and must not reach into device internals beyond the `DeviceInstance` fields. Suggested order: stage + stub + framing, views and tween, screen texture + demo, UI, export and clipboard, test hooks, narrow layout.

**Integration** (coordinator, after both land): delete `devices.stub.js` usage from the default path (keep the `?stub` switch), run checklist 1 to 12 headless, then tune by eye in this order: environment intensity and key light (section 4), material roughness per colour (section 3), shadow presets (4.2). Publish `index.html` plus all `.js` files as one static artifact.

Out of scope for v1: video or animated export, multiple devices in one scene, custom device sizes, text or logo overlays, status-bar injection, saved projects.
