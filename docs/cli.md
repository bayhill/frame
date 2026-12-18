# Frame command line reference

`frame` turns screenshots into device mockups without opening the page. It runs the same page in headless Chrome, so the files match what the Download button saves. This sheet covers that one command; it has no subcommands.

```
frame <images...> [options]
```

The images form one set, in the order given. A set shares one device and one look; only the caption and the orientation can differ per image.

## Requirements

| Need | Detail |
|---|---|
| Node.js | 20 or later |
| Dependencies | `npm install` in the repository folder |
| Browser | Google Chrome, or `CHROME_PATH` set to a Chrome or Chromium executable |
| Network | None once the dependencies are installed |

The package is not on the npm registry. Run the tool as `node bin/frame.mjs`, or run `npm link` once in the repository folder to get `frame` on your path. The examples below use `frame`.

## Images

- 1 to 40 images per run. Run the tool once per set for more.
- PNG, JPG or WebP. The type is read from the file's content, not its extension.

## Options

Every option is optional. Values are lower case and case sensitive, except hex colours and clay colour names.

### Device

| Option | Values | Default |
|---|---|---|
| `--device <id>` | `iphone`, `ipad`, `macbook`, `android`, `android-tablet`, `browser` | Picked from the first screenshot, see below |
| `--colour <id>` (also `--color`) | A finish of the chosen device, see the table below | The device's default finish |
| `--style <style>` | `real`, `clay` | `real` |
| `--clay-colour <colour>` (also `--clay-color`) | `white`, `stone`, `charcoal`, or a hex colour | `stone` |

| Device | Finishes | Default finish | Landscape | Store set |
|---|---|---|---|---|
| `iphone` | `natural`, `silver`, `black`, `glacier`, `burgundy`, `cosmic-orange`, `deep-blue` | `natural` | Yes | Yes |
| `ipad` | `space-black`, `silver` | `silver` | Yes | Yes |
| `macbook` | `space-black`, `silver` | `space-black` | No | Yes |
| `android` | `graphite`, `silver`, `sage` | `graphite` | Yes | Yes |
| `android-tablet` | `hazel`, `porcelain`, `rose` | `hazel` | Yes | Yes |
| `browser` | `light`, `dark` | `light` | No | No |

- `--clay-colour` without `--style` switches to clay.
- In clay style the finish is not visible; `--colour` is still checked against the device.
- If both spellings of an option are given, the British one wins.

**Automatic device.** Without `--device` or a look that names a device, the first screenshot decides. Every run starts on the iPhone:

| First screenshot | Device used |
|---|---|
| Any phone shape, Android included | `iphone` |
| Portrait 10:16, such as 1200 x 1920 or 1600 x 2560 | `android-tablet` |
| About 3:4 or 4:3, such as 2064 x 2752 | `ipad` |
| Landscape 16:10 or a Mac screen, such as 1440 x 900, 2560 x 1600 or 3024 x 1964 | `macbook` |
| Landscape 16:9, such as 1920 x 1080 | `browser` |
| Anything that fits no device, such as a square | `iphone` |

Android phone screenshots and landscape Android tablet screenshots therefore need `--device`, and so does a 16:10 capture meant for the browser window.

### View

| Option | Values | Default |
|---|---|---|
| `--view <view>` | `front`, `angled-left`, `angled-right`, `isometric`, `floating`, `flat-lay` | `angled-left`; `front` for `macbook` and `browser` |
| `--orientation <o>` | `portrait`, `landscape` | Each image follows its own shape |
| `--fit <mode>` | `fill`, `fit` | `fill` |
| `--glare` | Switch | Off |
| `--clean-status-bar` | Switch | Off |

- `--orientation` applies to every image. `landscape` is an error on `macbook` and `browser`.
- `fill` covers the screen and crops what does not fit. `fit` shows the whole screenshot.
- `--clean-status-bar` replaces the status bar with 9:41, full signal and a full battery. It only acts on `iphone` and `android` in portrait, when a status bar is found in the screenshot and the screenshot's shape is within 3% of the phone's screen. Otherwise the image is left as it is, without a warning.
- The switches on this sheet (`--glare`, `--clean-status-bar` and `--panorama`) can turn a setting on, not off. They cannot undo what a look turned on.

### Background and shadow

| Option | Values | Default |
|---|---|---|
| `--background <bg>` | `transparent`; a hex colour; a gradient: `mist`, `sand`, `fjord`, `moss`, `clay`, `night`; or two hex colours as `from,to` | `transparent` |
| `--shadow <strength>` | 0 to 1.5; 0 turns the shadow off | 1 |
| `--padding <percent>` | 4 to 25 | 10 |

Hex colours have six digits and can be written with or without `#`.

### Format and size

| Option | Values | Default |
|---|---|---|
| `--format <id>` | See the table below | `auto` |
| `--scale <n>` | `1`, `2`, `4` | 2 |
| `--panorama` | Switch | Off |

| Format | Size at scale 1 | Scales | Alpha |
|---|---|---|---|
| `auto` | Long edge 1600 px, cropped tight to the device | Yes | Yes |
| `16:9` | 1920 x 1080 | Yes | Yes |
| `4:3` | 1600 x 1200 | Yes | Yes |
| `1:1` | 1600 x 1600 | Yes | Yes |
| `9:16` | 1080 x 1920 | Yes | Yes |
| `appstore-iphone` | 1320 x 2868 | No | No |
| `appstore-ipad` | 2064 x 2752 | No | No |
| `store-set` | Every store size for the device, see below | No | No |

- With the default scale of 2, `16:9` writes 3840 x 2160 and `auto` writes a 3200 px long edge.
- Formats that do not scale ignore `--scale`.
- Formats without alpha are written as RGB PNGs. A transparent background becomes the solid colour `#F4F3F0` there, even when `--background transparent` is given, so set a colour or gradient to choose your own.
- `appstore-iphone` and `appstore-ipad` keep their portrait size in landscape. `store-set` swaps width and height in landscape, so a set that mixes portrait and landscape screenshots writes both kinds of folder, such as `ipad-13in-2064x2752` and `ipad-13in-2752x2064`.

**Panorama.** `--panorama` joins the set into one strip that runs across the frames, so the screenshots read as one picture when they sit side by side in a store listing:

- The devices move towards the middle of the set by up to a third of a frame, so a device can cross into the next frame and overlap its neighbour. Each one also sits a little lower than the one before it.
- The gradient runs once across the whole strip, from the first frame to the last, in place of once per frame.
- Every caption stays centred in its own frame, and all captions share the height of the tallest one, so the devices line up. The automatic caption colour is chosen per frame, so a strip that runs from dark to light gets light captions at one end and dark ones at the other.
- The files keep their names and sizes: one frame per screenshot, in order.
- It needs two or more screenshots, `iphone` or `android`, portrait, and a format without alpha (`appstore-iphone`, `appstore-ipad` or `store-set`). Anything else is an error.

**Store set sizes.** One folder per size, named `<name>-<width>x<height>`:

| Device | Folders in portrait |
|---|---|
| `iphone` | `iphone-6.9in-1320x2868`, `iphone-6.5in-1284x2778`, `iphone-6.3in-1206x2622` |
| `ipad` | `ipad-13in-2064x2752`, `ipad-12.9in-2048x2732` |
| `macbook` | `mac-2880x1800`, `mac-1440x900` |
| `android` | `google-play-phone-1080x1920` |
| `android-tablet` | `google-play-tablet-1200x1920` |

### Captions

| Option | Values |
|---|---|
| `--caption <text>` | The same caption above every image |
| `--captions <file>` | A UTF-8 text file, one caption per line, matched to the images in order |

- Use one or the other, not both.
- A caption is cut at 80 characters and wraps to at most three lines.
- A captions file may have fewer lines than there are images, and an empty line leaves that image without a caption. More lines than images is an error.

### Look

| Option | Values |
|---|---|
| `--look <link or code>` | A look copied from Frame with the link button: the full link ending in `#look=v1.…`, or the bare `v1.…` code |

A look carries the device, view, background, shadow and format settings on this sheet, panorama included, but not the screenshots or captions. A panorama from a look is used when the set allows it and left out, without an error, when it does not. It also carries three settings that have no option of their own: the camera angle of a free orbit, the caption colour, and the address shown in the browser window.

### Other

| Option | Effect |
|---|---|
| `--out <folder>` | Where the files go. Default: `mockups`. Created if missing. |
| `--software` | Software rendering, for machines without a GPU such as CI. Slower. |
| `-h`, `--help` | Print the options and exit. |

`CHROME_PATH` is the only environment variable the tool reads.

## Order of application

1. The page opens with its defaults. Nothing is remembered between runs.
2. The screenshots are loaded, and the first one picks the device.
3. `--look` is applied. With `--device` as well, the look's device and finish are dropped and the device's default finish is used.
4. Without a look, `--device` is applied.
5. `--style` and `--clay-colour`, then `--colour`.
6. `--view`, `--fit`, `--glare`, `--clean-status-bar`, `--background`, `--shadow`, `--format` with `--scale`, `--padding`.
7. `--panorama` is switched on and checked against the set.
8. Captions and `--orientation` are set on every image, and the files are rendered.

So an option always wins over the look, and an explicit device always wins over the automatic one.

## Output

- Every file is a PNG named `NN-<name>.png`: the image's position in the set, then its own file name without the extension. `home.jpg` given first becomes `01-home.png`.
- Characters that are not safe in file names are replaced with `-`, and the name is cut at 80 characters.
- With `store-set` the files go into one folder per size inside `--out`.
- Existing files with the same name are overwritten.
- One line per file is printed to standard output, the path and the pixel size separated by two spaces:

```
mockups/01-home.png  1735x3200
```

## Exit codes and errors

| Code | Meaning |
|---|---|
| 0 | Every file was written |
| 1 | Chrome could not start, the page could not start, an image could not be decoded, or rendering failed |
| 2 | Invalid arguments |

Errors go to standard error as `frame: <message>`. For exit code 2 a second line points to `--help`.

Most arguments are checked before Chrome starts. Five are checked after the screenshots are loaded, because they depend on the final device or the set: a finish the device does not have, `landscape` on a device that cannot turn, `store-set` on the browser, a look with no usable settings, and `--panorama` on a set it cannot join. No files are written in those cases. If rendering fails part way through a set, the files already written stay in place.

## Examples

`frame` only exists after `npm link`. Without it, write `node bin/frame.mjs` in its place, from the repository folder.

Each of these was run as written; the comments show what it wrote.

```
frame home.png
# mockups/01-home.png  1735x3200    iPhone, angled left, transparent

frame home.png --format 16:9 --scale 1 --background mist
# mockups/01-home.png  1920x1080

frame tablet.png --format store-set --out store
# store/google-play-tablet-1200x1920/01-tablet.png  1200x1920

frame pixel.png --device android --colour sage --format store-set --out store
# store/google-play-phone-1080x1920/01-pixel.png  1080x1920

frame tablet-wide.png --device android-tablet --colour rose --view floating
# mockups/01-tablet-wide.png  3200x2771    landscape, because the screenshot is

frame home.png settings.png --captions captions.txt --format appstore-iphone
# mockups/01-home.png  1320x2868
# mockups/02-settings.png  1320x2868

frame home.png settings.png profile.png --format appstore-iphone --background fjord --panorama
# mockups/01-home.png  1320x2868      one strip across three frames, the middle phone overlapped by its neighbours
# mockups/02-settings.png  1320x2868
# mockups/03-profile.png  1320x2868

frame home.png settings.png --device android --view angled-right --format store-set --background 1F2A5C,C8553D --panorama --out store
# store/google-play-phone-1080x1920/01-home.png  1080x1920      two phones that meet at the seam
# store/google-play-phone-1080x1920/02-settings.png  1080x1920

frame home.png --look 'https://bayhill.github.io/frame/#look=v1.…' --device ipad
# mockups/01-home.png  1600x1600    the look's square format, on an iPad in its default finish

frame shots/*.png --style clay --clay-colour 2F5D7C --software
# mockups/01-a.png  1735x3200       clay devices in a custom colour, rendered without a GPU
# mockups/02-b.png  1735x3200
```

### Camera angles

`--view` picks one of six camera angles. The same screenshot on the default iPhone, with the size each run wrote:

```
frame home.png --view front          # mockups/01-home.png  1707x3200    straight on
frame home.png --view angled-left    # mockups/01-home.png  1735x3200    turned to show the left edge (the default)
frame home.png --view angled-right   # mockups/01-home.png  1735x3200    turned to show the right edge
frame home.png --view isometric      # mockups/01-home.png  3200x2196    lying flat, seen from a corner above
frame home.png --view floating       # mockups/01-home.png  2031x3200    turned and tilted, with a deeper shadow
frame home.png --view flat-lay       # mockups/01-home.png  2618x3200    lying flat, seen from above at an angle
```

The MacBook has its own version of each view, with the lid open. A whole folder on a black iPhone from the front, on a transparent background:

```
frame shots/*.png --device iphone --colour black --view front --background transparent
```
