# Tests

Start the server first (`npm run serve`, http://localhost:8765). Scripts use Python Playwright with Pillow; set `CHROME_PATH` to use a specific Chrome. `common.py` holds what they share: the SwiftShader launch flags, the route that serves `node_modules/three` in place of the CDN, and opening the page until `__mockup.ready`.

Set `FRAME_READY_BUDGET` (seconds, default 5) to give check 1 more time on a slow machine.

| Script | What it does | Run |
|---|---|---|
| `b_accept.py` | The acceptance suite, 24 checks. Exits non-zero on a failure. | `npm test` |
| `cli.test.mjs` | The command line tool on two generated PNGs with `--software`: file names, pixel sizes, App Store PNG without alpha, store set folders, a panorama across the seam, a look link, exit code 2. Needs Chrome or `CHROME_PATH`; starts its own server. | `npm run test:cli` |
| `b_eval.py` | Opens the page, evaluates JS expressions, optionally screenshots. | `python3 test/b_eval.py --vp 1280x720 --shot x.png 'js...'` |
| `shoot.py` | Renders every device and view into `test/out`, with a contact sheet. | `npm run shots` |
| `a/check_a.py` | Device builder checks on `a/preview.html`: screen colour, bounds, UVs, dispose. Prints results. | `python3 test/a/check_a.py` |
| `a/shoot_a.py` | Renders devices on `a/preview.html` into `test/a/out` (or `OUT`). Arguments: devices, views, colours, size. | `python3 test/a/shoot_a.py iphone front natural 400` |
| `a/sheet.py` | Joins images into one sheet. | `python3 test/a/sheet.py out.png a.png b.png` |
| `r/edge_accept.py` | With the drop shadow on and a transparent background, the four edge rows stay alpha 0. Prints the failure count. | `python3 test/r/edge_accept.py` |
| `r/laptop_accept.py` | MacBook ground shadow and framing across formats and views. Prints the failure count. | `python3 test/r/laptop_accept.py` |
| `r/tile_test.py` | A tiled export matches a single-pass export. Prints the difference. | `python3 test/r/tile_test.py` |
| `r/robust.py` | Resize rendering and WebGL context loss during a tiled export. | `python3 test/r/robust.py` |
| `r/orbit_end.py` | Time from releasing a drag to the tight frame being recomputed. | `python3 test/r/orbit_end.py` |
| `r/shoot_r.py` | Renders `device:colour:view[:bg[:WxH[:extra]]]` specs into a folder. | `python3 test/r/shoot_r.py out iphone:natural:front:t:600x600` |

`iframe.html` is a manual page that embeds the app in a sandboxed iframe.
