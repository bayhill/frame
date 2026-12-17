# Frame: review of the integrated build

Reviewer pass over `devices.js` (A) and `index.html`, `app.js`, `stage.js`, `views.js`, `screen.js`, `demo.js`, `export.js` (B).
Evidence images are in `test/out_review/` unless another folder is named. All renders are headless Chrome on SwiftShader, so anything about real GPU memory or timing is marked "not verified".

## Verdict

Functionally solid. `test/b_accept.py` passes 10/10, there are no console errors, only `cdn.jsdelivr.net` is contacted, idle frame count is 0 over 2 s, and the full user flow works (1920x1080 PNG onto iPhone picks landscape, shows the 1.78:1 vs 2.17:1 notice, Fill and Fit behave, device switching keeps the image, 4x export gives 6400x4064 in about 5 s, transparent corners are alpha 0, solid corners are exactly `#1B1C1E`). Geometry is crisp at 4x (`crop4x_a.png`), preview and export match in composition, and the sandboxed iframe path degrades correctly to the save modal (`iframe_download.png`).

What holds it back is the look, not the plumbing: the lighting is flat, metal finishes render about two stops darker than their swatches, and the MacBook floats above a shadow that is barely there. Those three are what a designer will notice in the first ten seconds.

Scope note: three items below (1, 2, 3) change numbers the spec fixed. As spec author I am overriding sections 4, 4.2 and 5.1 for those; nothing in the section 2 contract changes.

---

## P0: must fix

### 1. Lighting is flat and metal frames read far darker than their swatch
- **Files:** `stage.js` `_buildEnvironment()` and `_placeCamera()`; then `devices.js` `finish()` / `finishMetal()`.
- **Wrong:** `RoomEnvironment` at intensity 0.85 is a dim grey box with a few small emitters. Metals (metalness 1) are nothing but a mirror of it, so the frame is a uniform dull band with no highlight streak, and its tone bears no relation to the chosen colour. `finishMetal()` then desaturates 30% and lifts darks to compensate, which makes it worse for light finishes.
- **Evidence (sampled side band, tilt-left):** Natural renders `#605D58` against swatch `#B5AFA6` (`test/out_b_real/iphone__tilt-left.png`); White renders `#848380` against `#E3E1DB` (`dark/iphone__tilt-left__white.png`); Desert renders `#5B4739` against `#C4A48C`, a brown phone (`side_iphone_desert.png`); Black Titanium is a featureless `#2E2E30` strip (`c1.png`) and loses its edge on a dark background (`c2.png`). Silver MacBook deck reads `#99999A` against `#D3D4D6` (`macbook_silver_front.png`). Conversely the Space Black MacBook deck seen from behind reads `#D1D3D7`, so the laptop looks two-tone (`back_macbook.png`). The one good frame is `drag_free.png`, where the side happens to mirror a bright panel: that is the look every preset should have.
- **Fix:** Replace `RoomEnvironment` with a purpose-built studio scene passed to `pmrem.fromScene(studio, 0.02)`: a mid-grey shell (linear about 0.18, not near-black) plus emissive `MeshBasicMaterial` cards with HDR colours: a large overhead softbox (about 6), a tall strip on the key side (about 10), a narrower strip rear on the opposite side as kicker (about 8), and a low front fill card (about 1.5). Rotate it with the camera so the strips always land on the visible edge: `scene.environmentRotation.y = az` (radians) each frame in `_render` and in `renderExport`. Raise `environmentIntensity` to about 1.1. Then delete the 30% desaturation in `finishMetal()` and re-tune `finish()` lift so it only applies to the two black finishes.
- **Accept when:** the visible side band in tilt-left averages within 15% luma of the swatch for Natural, White, Desert and Silver; Black Titanium and Space Black show a visible light-to-dark gradient along the band and a bright bevel line that separates them from a `#1B1C1E` background; the Space Black deck never reads lighter than `#6A6A6E` at any orbit angle; check 3 (screen colour within 2 per channel) still passes.

### 2. MacBook has no contact shadow and the shadow plane distorts the framing
- **Files:** `stage.js` `makeGroundTexture()`, `setDevice()`, `worldPoints()` (`GROUND_FRAME_INSET`).
- **Wrong:** peak shadow alpha in the export is 59/255 and it is a wide haze; nothing is dark where the base meets the surface, so the laptop hovers. The haze corners are also framing points, so the device is pushed off-centre and shrunk: in a 16:9 Floating export the laptop fills roughly 55% of the height instead of 76%.
- **Evidence:** `c3.png` (crop of `test/out_b_real/macbook__tilt-left.png` on `#F4F3F0`), `macbook_silver_front.png`, `macbook_hero_169.png` and `s2.png` tile 1 and 6.
- **Fix:** build the texture from two passes with different jobs: a contact pass (footprint inset 2%, `shadowBlur` about 8 at 512 px, alpha 0.85) and an ambient pass (`shadowBlur` about 30, alpha 0.35). Raise material opacity to about 0.6 x intensity. Shift the plane 6 to 8 mm towards the key-light side opposite so the shadow is not symmetric. Frame on device points only, and add the shadow as a small fixed allowance (`GROUND_FRAME_INSET` about 0.63, footprint plus 5%).
- **Accept when:** alpha directly under the front edge is at least 130/255 at strength 100%, falls below 10/255 within 12% of the base width, the device centre is within 2% of the frame centre in every laptop preset, and edge rows of the export stay at alpha 0.

### 3. Laptop presets use a wide lens: the base balloons in front of the lid
- **File:** `views.js` `VIEWS.laptop`.
- **Wrong:** at fov 22 the camera sits about 750 mm from the front edge, so the front of the base renders about 1.29x wider than the lid 221 mm behind it. `front` is the MacBook default, so this is the first thing users see.
- **Evidence:** `macbook_silver_front.png`, `ui_dark_1280.png`.
- **Fix:** `front` fov 12, el 9; `tilt-left` and `tilt-right` fov 14, el 14; `hero` fov 16; `flat` fov 16, el 42 (at el 50 the screen is too foreshortened to read, see row 4 column 6 of `test/out_b_real/contact.png`). Keep `isometric` at 10. Re-run check 6 after the change.

---

## P1: should fix

### 4. 4x export is guarded by longest edge only, and failures are silent
- **Files:** `export.js` `guardSize()`, `renderComposite()`; `stage.js` `renderExport()`.
- **Wrong:** 6400x4064 is 26 MP. With `antialias:true` the default framebuffer is multisampled, so the transient cost is roughly 0.9 GB (MSAA colour and depth, resolve buffer, plus the 104 MB 2D canvas). That is a context-loss risk on integrated GPUs, and on iPadOS the 2D canvas limit is 16.7 MP while `smallTouch` only catches phones. If the context is lost mid-export, `renderExport` returns a blank canvas and the user gets a "Saved" toast for an empty PNG. Not verified on real hardware: SwiftShader passed 6400x4800 in 3.5 s.
- **Fix:** render in tiles. Keep the GL canvas at no more than 2048x2048, loop `camera.setViewOffset(W, H, x, y, tw, th)`, and `drawImage` each tile into the output canvas in the same task; build the shadow source from a single extra full-frame pass at no more than 1600 px. Add an area cap of 16.7 MP when `navigator.maxTouchPoints > 0`. After every tile check `gl.isContextLost()` and throw so `doDownload` shows "Export failed. Try a smaller size." `copyPNG` needs the same rejection path.

### 5. Floating shadow is cut by the frame edge
- **Files:** `views.js` (`hero` pad and `SHADOWS.dramatic`), or `stage.js` fit.
- **Wrong:** `dramatic` reaches dy 0.07 + blur 0.11 below the silhouette but minimum padding is 0.14. The bottom row of the export has alpha 7 to 8 (11 to 12 at 150% strength): a faint straight line when the transparent PNG sits on a white slide.
- **Evidence:** bottom-row alpha measured on `test/out_b_real/{iphone,android,ipad,browser}__hero.png`.
- **Fix:** give the fit an asymmetric allowance: add `dy + 1.3 * blur` of the active shadow preset to the bottom padding only (and half the blur to the other three sides) whenever the drop shadow is on. Add an acceptance check: with shadow on and a transparent background, all four edge rows are alpha 0 at strength 150%.

### 6. View controls fall below the fold
- **File:** `index.html` (sidebar CSS).
- **Wrong:** at 1280x720 the sidebar shows Screenshot, Device and Colour, then the sticky Export block; View, Orientation and Background all need a scroll (`ui_dark_1280.png`). At 1440x900 the View chips are half hidden as soon as an image is loaded, because the aspect notice adds 90 px (`flow1_iphone_1920.png`).
- **Fix:** one row of five device cards (icon 32 px, card height 60 px, no 3 + 2 grid); dropzone 72 px; put Colour swatches on the Device section's header row; merge Orientation into the View section as a compact segmented control on the header row. Target: View chips fully visible at 1280x720 with an image loaded.

### 7. Published build silently falls back to grey stub boxes
- **File:** `app.js` lines 13 to 23.
- **Wrong:** any load failure of `devices.js` (CDN hiccup on `three/addons`, a syntax error, a missing file in the artifact) is swallowed and the user gets featureless grey slabs with no message.
- **Fix:** use the stub only when `?stub` is present. Otherwise show an error state in the stage ("The device models could not be loaded. Reload to try again.") and log the error. Do not publish `devices.stub.js` with the artifact.

### 8. Save modal in an embedded frame: always shown, file name lost
- **Files:** `export.js` `downloadPNG()`, `index.html` `#saveModal`.
- **Wrong:** when `self !== top` the modal appears even if the download succeeded (frames with `allow-downloads`), and "Save image" on a blob URL produces a UUID file name. The 4x path can also outlive the click's user activation, so the programmatic click is dropped.
- **Evidence:** `iframe_download.png`; console warning "Download is disallowed" under `test/iframe.html`.
- **Fix:** put a real `<a download="mockup-...png" href="blob:...">Download PNG</a>` button and a "Copy image" button inside the modal: a fresh user click there always carries activation. Show the file name and pixel size in the modal. Keep the right-click hint as secondary text, with a full stop.

### 9. Auto frame waits for orbit damping to die out
- **File:** `stage.js` `_frame()` (`_orbitSettlePending`).
- **Wrong:** the tight frame is recomputed only when `controls.update()` returns false. With `dampingFactor` 0.08 that is well over a second after release (still stale 1.5 s after mouse-up in `drag_free.png`; the size badge said 1761 x 3200 while the export that followed was 1440 x 3200).
- **Fix:** fire `onOrbitEnd` when the per-frame angular change drops below 0.05 degrees, or 250 ms after pointer-up, whichever comes first. Keep rendering the damping tail.

### 10. Demo canvases are cached for ever
- **File:** `app.js` `demoCache`.
- **Wrong:** up to eight full-resolution canvases (3024x1964, 2880x1800, two of 1668x2420, four phone sizes) stay alive: about 120 MB of 2D canvas memory, retained even after the user uploads their own image. Mobile Safari has a hard total canvas budget.
- **Fix:** keep one entry (current key); clear it when `state.image` is set. Zero the old canvas (`width = height = 0`) on eviction. Do the same for the previous screen canvas in `recomposeScreen()` after `screenTex.dispose()`.

### 11. Fit letterbox colour comes from one pixel
- **File:** `screen.js` `cornerColour()`.
- **Wrong:** a single top-left pixel decides the bands. On the 1920x1080 test image that produced two saturated blue bands (`flow1_fit.png`); any screenshot with a coloured sidebar or status bar does the same.
- **Fix:** sample the full left and right columns (or top and bottom rows, depending on which sides get bands), use the colour only if at least 90% of samples agree within 6 per channel, otherwise use `#000000`. Use the two sides independently so each band matches its neighbour.

### 12. Hosted-frame resize flicker and stale pixel ratio
- **File:** `stage.js` `resize()`, constructor.
- **Wrong:** `ResizeObserver` runs after `requestAnimationFrame` callbacks in the same frame, so `renderer.setSize` clears the canvas and the paint happens before the scheduled render: the device blinks while the host panel is resized (from code reading, not captured). `setPixelRatio` is read once, so moving the window to another display or zooming leaves the preview soft or oversized.
- **Fix:** in `resize()` cancel the pending frame and call `_frame()` synchronously. Re-read `devicePixelRatio` in `resize()` and on a `matchMedia('(resolution: ...dppx)')` change.

---

## P2: nice to have

13. **Side buttons look like outlined slots** (`devices.js` `btn()`; `side_iphone_desert.png`, `drag_free.png`). The 0.45 radius on a 1.0 mm box leaves no flat face, so only the rim catches light. Use radius 0.25, protrude 0.35 mm, and give `buttonMetal` roughness 0.24.
14. **Phone and tablet backs are a single flat tone** (`s1.png`). Once item 1 lands, lower back-glass roughness to about 0.42 and raise clearcoat to 0.5 so the overhead softbox gives a soft vertical gradient.
15. **MacBook keyboard reads as brickwork** (`c3.png`). Raise key-to-well contrast (well `#0A0A0B`, keys `#1C1C1F`, roughness 0.5) and reduce the chin from 14.8 to about 10 mm (screen top edge stays put).
16. **Screen glare is barely visible when switched on** (`hero_white_clay_glare.png`). Raise the stops to 0.22 and 0.09, or remove the control.
17. **Drop shadow is always the silhouette shifted straight down.** For `hero`, offset x by about 0.02 M away from the key side and scale the large layer by 1.04 so the device reads as floating rather than stuck to the page.
18. **Context loss leaves promises hanging** (`stage.js` `_frame()` returns before resolving `_waiters`). Resolve or reject waiters when `lost` is set, and disable the export buttons until `webglcontextrestored`.
19. **Narrow layout: the preview scrolls away** while the controls are being used (`ui_narrow.png`). Make `.stage` `position: sticky; top: 0` at 40vh under 860 px, and hide the paste hint when `maxTouchPoints > 0`.
20. **Copy button never shows its busy state**: the render is synchronous inside the click, so "Rendering" is not painted. Acceptable; if item 4 makes export async in tiles, keep the `ClipboardItem` promise created synchronously in the handler.
21. **"Free orbit" chip does nothing visible when clicked.** Either drop the chip (dragging already switches to it) or give a two-second 20 degree nudge so the affordance is clear.
22. **Persisted background values are not validated** (`app.js` `loadPersisted()`): check `color` against `/^#[0-9a-f]{6}$/i` and `gradientId` against `GRADIENTS`.
23. **Copy nits** (no em-dashes found, spelling is British throughout): add full stops to "You can also paste with Ctrl+V" and "Right-click the image and choose Save image"; size strings use the letter "x", which Inter happens to render as a multiplication sign between digits but other fonts will not, so use a real "×" deliberately in the badge, size line and file card (keep "x" in file names).

---

## Suggested order

1, then 2 and 3 together (re-shoot the contact sheet after each), then 5, 4, 6, 7, 8. Items 9 to 12 are small and independent. Re-run `python3 test/b_accept.py` after 1, 3, 4 and 5; add the two new checks named in items 2 and 5.
