# Frame: device mockup generator

Browser tool that puts a screenshot onto a realistic 3D device (iPhone, Android, iPad, MacBook, browser window) and exports a high-res PNG. A free, open source alternative to Mockuphone for decks, App Store screenshots and marketing. MIT licensed. Maintainer: Emil Bergwik.

## Stack and constraints
- Static ES modules, no build step, no bundler. three.js r170 (minified build) loaded via importmap from `cdn.jsdelivr.net` (`three@0.170.0`), with `modulepreload` links for every module the page imports. The version appears in several URLs in `index.html` (importmap and preload links) and in `package.json`; keep them all on the same pinned version, and keep each preload URL identical to the URL the import resolves to; the test harness serves `node_modules/three` in place of the CDN.
- All devices are procedural three.js geometry in `devices.js`. No external model files.
- Also runs as a claude.ai artifact (sandboxed iframe, CSP: scripts only from the CDN allowlist, no remote images, script downloads blocked). Downloads go through the claude.ai `downloads` capability (`window.claude.use('downloads')`) with a save-modal fallback; see `export.js`. Anywhere else, the normal browser download path is used.
- UI copy: British English, no em-dashes, calm and professional.
- Screen colour accuracy is a hard requirement: the screen is `MeshBasicMaterial`, `toneMapped:false`, sRGB texture. Acceptance check 3 verifies pixels within 2 per channel.
- Render on demand only. Never add a continuous rAF loop when idle.

## Files
- `index.html`: importmap, design tokens (light/dark), sidebar, stage layers, modals, boot error handling.
- `app.js`: state store (`setState(patch, {animate})`, persisted as `frame.v1` in localStorage), UI wiring, drag/drop/paste, shortcuts, `window.__mockup` test hooks. Dropped, pasted or browsed screenshots move to the device they clearly fit (`betterDevice`), with Undo; the test hooks never do. Several screenshots form a set (`shots`; `state.image` is the active one and the only one with a decoded bitmap) that shares one look; each shot has its own caption (`shot.caption`, `state.caption` for the demo screen, which the first shot of a new set takes over); the caption colour (`captionTone`) is shared. `validPatch` is the one validator for stored state and shared looks. A look (`LOOK_KEYS`: everything but the screenshots and captions, plus the orbit angles in Free orbit) travels as `v1.` and base64url JSON (`lookCode`, `decodeLook`, `applyLook`): as `#look=` on the page URL (applied on load and on `hashchange`, then removed from the address bar), pasted as a link or bare code, or copied with the link button in the header (a bare code when embedded). The store set format renders every size in `STORE_SIZES` for the device: `storeSizes()` and `storeIndex` pick the size `frameTarget` and `outputSize` use, and `downloadSet` (shared with Download all) loops over shots and sizes into one ZIP with a folder per size.
- `stage.js`: renderer, procedural studio environment (built from `STUDIO` in `views.js`, rotates with camera), framing solver, OrbitControls, tweens, drop shadow layer, caption (`captionLines`, balanced breaks, `drawCaption`, drawn on its own layer and in the export; its height is reserved as extra top padding, `captionSpace`), MacBook ground shadow, tiled export (`renderExport`, `renderExportTiled`), context-loss handling. `?debug` exposes `window.__stage`.
- `views.js`: view presets per device class (camera az/el/fov, padding), shadow presets, formats, store set sizes per device (`STORE_SIZES`, portrait or the device's natural orientation, swapped for landscape), backgrounds, studio lights (`STUDIO`). Pure data.
- `devices.js`: `DEVICES`, `DEVICE_ORDER`, `CLAY_COLORS`, `buildDevice(id, {colorId, style, clayColor, screenTexture, urlText})`. Device contract: mm units, group centred on the origin; slab devices are built upright (width X, height Y, depth Z, screen facing +Z, top at +Y), the MacBook has its base in the XZ plane with the front edge at +Z and the lid tilted back 12 degrees; `screenMesh` UVs span 0..1 over the screen with v=1 at the top, so a canvas texture shows upright; the screen has rounded corners as geometry, not alpha; landscape is not the builder's concern (`orientGroup` and `screen.js` handle it); materials are created per instance and `dispose()` leaves the app's screen texture alone; front glass, screen, island, notch or punch-hole sit 0.02, 0.05 and 0.08 mm above the front face to avoid z-fighting; no shadow maps, no logos; `framePoints` are the bounding box corners (MacBook: base corners plus lid corners) and `groundShadow` is null except on the MacBook; `style: 'clay'` swaps every non-screen material for one matt material in three tones of `clayColor` (base, shade for borders, island, holes and lenses, accent for keys, trackpad and lens rings; each builder lists its materials in `clay`), calibrated by `CLAY_RESPONSE` so a face towards the camera renders close to the chosen colour; `setClayColor` changes it live, a style change rebuilds the device. Screen glare is a shader patch (`addGlass`) on the screen, border and island or notch that mirrors the `STUDIO` cards plus glass-only `panels`; off adds nothing to the pixels.
- `screen.js`: fill/fit, `capArea` (16.7 MP canvas cap on iOS and touch-only devices), `thumbnail` (160 px set thumbnails), letterbox colour, landscape pre-rotation, texture resolution, status bar detection and cleaning (`findStatusBar`), black strip above full-screen Mac windows (`notchStrip`).
- `demo.js`: built-in "Palette" demo screenshots per device.
- `export.js`: compositing, size guards (area cap from `screen.js`), PNG download (`rgbPNG`, a small RGB PNG encoder without alpha, for the App Store formats; `canvasToBlob` otherwise), set download as a store-only ZIP, clipboard copy.
- `test/common.py`: shared by every test script (launch flags, CDN route to `node_modules/three`, open the page until ready).
- `docs/renders/`: reference renders of the current state.

## Running
```
npm install            # installs three 0.170.0 for local tests
npm run serve          # http://localhost:8765/index.html
```
Tests use Python Playwright (`pip install playwright pillow && python3 -m playwright install chromium`). Set `CHROME_PATH` to use a specific Chrome; otherwise Playwright's bundled Chromium is used. Start `npm run serve` first. CI runs the suite in `.github/workflows/test.yml`.
- `npm test` (`test/b_accept.py`): 23 acceptance checks, labelled 1 to 24 because 3 and 4 are one check (load, alpha, colour accuracy, shadow, framing, landscape, aspect notice, idle, 6400 px export, solid background, automatic device, clean status bar, glare, full-screen Mac window, set as ZIP, double-click on Remove, free orbit after reload, App Store PNG without alpha, custom gradient, caption, clay style, shareable look, store set). The suite prints `23/23 passed`; keep it there. Set `FRAME_READY_BUDGET` (seconds, default 5) to give check 1 more time on a slow machine.
- `npm run shots` (`test/shoot.py`): renders every device x view via `window.__mockup` into `test/out/contact.png` plus `ui.png`. Options: `--devices --views --colors --size WxH --image /path --query debug`.
- `test/b_eval.py --vp 1280x720 --shot x.png 'js...'`: evaluate JS and screenshot.
- `test/a/`: device-level preview page and checks. `test/r/`: rendering checks (laptop shadow, edge alpha, tiling, orbit timing, context loss). `test/README.md` lists every script.
Tests launch Chrome with SwiftShader flags so results match across machines; a real GPU is much faster.

## Open items
- The iPhone's back still has the older camera layout (a square plateau with three lenses); current Pro models have a full-width camera plateau.
- MacBook chin under the screen is tall; shortening the lid needs the hinge and `framePoints` moved too.
- Detail leftovers: MacBook feet, HDMI port detail, antenna bands on bevels, speaker grille moire at grazing angles.
- Not yet tested in real Safari or on iPad.
- Status bar cleaning and the notch strip have only been tested on synthetic screenshots.
- Ideas: multi-device scenes, turntable video, scrolling capture video, backgrounds from the screenshot's own colours, light and dark pair, more devices (watch, Android tablet, desktop display, TV), lighting presets, backdrop image, reordering a set and per-shot views.
