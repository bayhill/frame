<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/logo/frame-lockup-dark.svg"><img src="docs/logo/frame-lockup.svg" alt="Frame" height="56"></picture></h1>

Drop in a screenshot, pick a device and a view, export a high-resolution PNG of a realistic 3D device mockup. Free, runs entirely in the browser.

**[Open Frame](https://bayhill.github.io/frame/)**

![All devices and views](docs/renders/all-devices-all-views.png)

- Devices: iPhone, iPad, MacBook, Android phone, Android tablet, browser window, each in several finishes
- Clay style: every device in one matt colour, a preset or your own, with the screenshot still in exact colours
- Views: Front, Angled left, Angled right, Isometric, Floating, Flat lay, Free orbit; portrait or landscape
- Background: transparent, solid colour, or a gradient from a preset or your own two colours; soft drop shadow
- Export: 1x, 2x or 4x PNG, or copy to clipboard for PowerPoint and Keynote
- Captions: a headline above the device, one per screenshot
- Store sizes: single App Store sizes for iPhone and iPad, or a store set with the main App Store or Google Play (phone or tablet) sizes for the device in one ZIP, a folder per size, all as PNGs without an alpha channel
- Panorama: two or more phone screenshots joined into one strip across the store frames, with devices that cross the seams and one gradient behind them all
- Shareable looks: copy a link that carries every setting but your screenshot, so a team's mockups match
- Sets: drop several screenshots, style them once and download them all as a ZIP
- Clean status bar: 9:41, full signal and a full battery on phone screenshots
- Screen glare that mirrors the studio lights as you turn the device
- Keyboard orbit: focus the preview and turn the device with the arrow keys
- Exact screen colours (no tone mapping on the screenshot)

## Run locally
```
npm install
npm run serve
```
Open http://localhost:8765/. No build step: edit the `.js` files and reload.

## Publishing
A push to `main` publishes the page to GitHub Pages once the tests pass (the `pages` job in `.github/workflows/test.yml`). Pages has to be switched on once: Settings, Pages, Source: GitHub Actions. Until then the job is skipped.

## Command line
Turn screenshots into mockups without opening the page, for scripts and CI. The tool runs the same page in headless Chrome, so the files match what the Download button saves. It needs Google Chrome installed (or `CHROME_PATH` set to a Chrome or Chromium) and `npm install` in this folder; `npm link` once makes it available as `frame`.
```
node bin/frame.mjs shots/*.png --device iphone --view floating --out mockups
node bin/frame.mjs home.png settings.png --look 'https://bayhill.github.io/frame/#look=v1.…' --format store-set
node bin/frame.mjs shots/*.png --captions captions.txt --background mist --format appstore-iphone
```
Screenshots given together form one set and share one look. A look link copied from the page sets everything first; the other options override it. `--captions` takes one caption per line, in the order of the images. `--panorama` joins a set of phone screenshots into one strip across the store frames. Without `--device` or a look, the device that fits the first screenshot is used. `--software` renders without a GPU. `node bin/frame.mjs --help` lists every option and value, and [docs/cli.md](docs/cli.md) is the full reference.

## Browser support
Needs import maps and WebGL2: Safari 16.4, Chrome 89 or Firefox 108 or later.

## Tests
```
npm run serve                  # in one terminal
pip install playwright pillow && python3 -m playwright install chromium
npm test                       # 24 acceptance checks
npm run test:cli               # the command line tool (needs Chrome)
npm run shots                  # every device and view into test/out
```
See `test/README.md` for the other scripts and `CLAUDE.md` for architecture and open items.

## Licence
MIT, see [LICENSE](LICENSE).

## Trademarks
Frame is an independent project, not affiliated with or endorsed by Apple, Google or any device maker. The devices are simplified illustrations made for mockups, not exact replicas, and carry no logos. Device and finish names are used only to describe the mockups. iPhone, iPad, MacBook and App Store are trademarks of Apple Inc. Android and Google Play are trademarks of Google LLC. All other product names belong to their owners.
