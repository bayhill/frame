#!/usr/bin/env node
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { PRESET_IDS, VIEW_LABELS, FORMATS, STORE_SIZES, GRADIENTS } from '../views.js';
import { DEVICES, DEVICE_ORDER, CLAY_COLORS } from '../devices.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const THREE_DIR = join(ROOT, 'node_modules', 'three');
const SOFTWARE_FLAGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const MAX_IMAGES = 40;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const STYLES = ['real', 'clay'];
const ORIENTATIONS = ['portrait', 'landscape'];
const FITS = ['fill', 'fit'];
const SCALES = ['1', '2', '4'];
const LOOK_CODE = /(?:^|#look=)v1\.([\w-]+)$/;

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const VIEW_NAMES = Object.fromEntries(PRESET_IDS.flatMap((id) => [[id, id], [slug(VIEW_LABELS[id]), id]]));
const CLAY_NAMES = Object.fromEntries(CLAY_COLORS.map((c) => [slug(c.label), c.hex]));
const FORMAT_IDS = FORMATS.map((f) => f.id);
const STORE_SET = 'store-set';

const OPTIONS = {
  out: { type: 'string', default: 'mockups' },
  look: { type: 'string' },
  device: { type: 'string' },
  colour: { type: 'string' },
  color: { type: 'string' },
  style: { type: 'string' },
  'clay-colour': { type: 'string' },
  'clay-color': { type: 'string' },
  view: { type: 'string' },
  orientation: { type: 'string' },
  fit: { type: 'string' },
  background: { type: 'string' },
  shadow: { type: 'string' },
  format: { type: 'string' },
  scale: { type: 'string' },
  padding: { type: 'string' },
  panorama: { type: 'boolean' },
  glare: { type: 'boolean' },
  'clean-status-bar': { type: 'boolean' },
  caption: { type: 'string' },
  captions: { type: 'string' },
  software: { type: 'boolean' },
  help: { type: 'boolean', short: 'h' }
};

class UsageError extends Error {}

const message = (e) => String((e && e.message) || e).split('\n')[0].replace(/^\w+\.\w+: (?:Error: )?/, '');

function help() {
  const list = (items) => items.join(', ');
  const colours = DEVICE_ORDER.map((id) => `                             ${id}: ${list(DEVICES[id].colors.map((c) => c.id))}`).join('\n');
  const views = list(PRESET_IDS.map((id) => slug(VIEW_LABELS[id])));
  const storeDevices = list(DEVICE_ORDER.filter((id) => STORE_SIZES[id]));
  return `Usage: frame <images...> [options]

Puts screenshots (PNG, JPG or WebP) on a 3D device and writes the PNGs the Download button
in Frame would save. The images form one set, in the order given, and share one look.

Options:
  --out <folder>             Where the files go (default: mockups)
  --look <link or code>      A look copied from Frame, applied before the options below
  --device <id>              ${list(DEVICE_ORDER)}
                             Without it (or a look), the device that fits the first screenshot
  --colour <id>              Device finish (also --color):
${colours}
  --style <style>            ${list(STYLES)}
  --clay-colour <colour>     Clay colour as a hex value or ${list(Object.keys(CLAY_NAMES))} (also --clay-color)
  --view <view>              ${views}
  --orientation <o>          ${list(ORIENTATIONS)}
  --fit <mode>               ${list(FITS)}
  --background <bg>          transparent, a hex colour, a gradient (${list(GRADIENTS.map((g) => g.id))})
                             or two hex colours as from,to
  --shadow <strength>        0 to 1.5; 0 turns the shadow off
  --format <id>              ${list(FORMAT_IDS)}
                             ${STORE_SET} writes every store size, a folder per size (${storeDevices})
  --scale <n>                ${list(SCALES)}, for the formats without a fixed size
  --padding <percent>        4 to 25
  --panorama                 Join two or more portrait phone screenshots into one strip across
                             the frames, for the formats without alpha
  --glare                    Screen glare
  --clean-status-bar         9:41, full signal and a full battery on phone screenshots
  --caption <text>           The same caption above every image
  --captions <file>          One caption per line, matched to the images in order
  --software                 Software rendering, for machines without a GPU such as CI
  -h, --help                 Show this help

Hex colours can be written with or without #. Needs Google Chrome; set CHROME_PATH to use
another Chrome or Chromium. Exit codes: 0 done, 1 rendering failed, 2 invalid arguments.

Examples:
  frame shots/*.png --device iphone --view floating --out mockups
  frame home.png settings.png --look '<link copied from Frame>' --format ${STORE_SET}
  frame shots/*.png --captions captions.txt --background mist --format appstore-iphone
`;
}

function hex(value) {
  const m = /^#?([0-9a-f]{6})$/i.exec(value);
  return m ? '#' + m[1].toUpperCase() : null;
}

function oneOf(option, value, allowed) {
  if (!allowed.includes(value)) throw new UsageError(`--${option} must be one of ${allowed.join(', ')}, not '${value}'.`);
  return value;
}

function number(option, value, min, max) {
  const n = Number(value);
  if (value.trim() === '' || !Number.isFinite(n) || n < min || n > max) throw new UsageError(`--${option} must be a number from ${min} to ${max}, not '${value}'.`);
  return n;
}

function background(value) {
  if (value === 'transparent') return value;
  if (hex(value)) return hex(value);
  if (GRADIENTS.some((g) => g.id === value)) return { gradient: value };
  const pair = value.split(',').map(hex);
  if (pair.length === 2 && pair.every(Boolean)) return { from: pair[0], to: pair[1] };
  throw new UsageError(`--background must be transparent, a hex colour, ${GRADIENTS.map((g) => g.id).join(', ')} or two hex colours as from,to, not '${value}'.`);
}

function decodeLook(text) {
  const m = LOOK_CODE.exec(text.trim());
  if (!m) return null;
  try {
    const look = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
    return look && typeof look === 'object' && !Array.isArray(look) ? look : null;
  } catch (e) {
    return null;
  }
}

const encodeLook = (look) => 'v1.' + Buffer.from(JSON.stringify(look)).toString('base64url');

function settings(values) {
  const s = {};
  if (values.look !== undefined) {
    s.look = decodeLook(values.look);
    if (!s.look) throw new UsageError('--look must be a look link or code copied from Frame.');
  }
  if (values.device !== undefined) s.device = oneOf('device', values.device, DEVICE_ORDER);
  s.colour = values.colour ?? values.color;
  if (values.style !== undefined) s.style = oneOf('style', values.style, STYLES);
  const clay = values['clay-colour'] ?? values['clay-color'];
  if (clay !== undefined) {
    s.clay = CLAY_NAMES[clay.toLowerCase()] || hex(clay);
    if (!s.clay) throw new UsageError(`--clay-colour must be a hex colour or ${Object.keys(CLAY_NAMES).join(', ')}, not '${clay}'.`);
  }
  if (values.view !== undefined) {
    s.view = VIEW_NAMES[values.view];
    if (!s.view) throw new UsageError(`--view must be one of ${PRESET_IDS.map((id) => slug(VIEW_LABELS[id])).join(', ')}, not '${values.view}'.`);
  }
  if (values.orientation !== undefined) s.orientation = oneOf('orientation', values.orientation, ORIENTATIONS);
  if (values.fit !== undefined) s.fit = oneOf('fit', values.fit, FITS);
  if (values.background !== undefined) s.background = background(values.background);
  if (values.shadow !== undefined) s.shadow = number('shadow', values.shadow, 0, 1.5);
  if (values.format !== undefined) s.format = oneOf('format', values.format, FORMAT_IDS);
  if (values.scale !== undefined) s.scale = Number(oneOf('scale', values.scale, SCALES));
  if (values.padding !== undefined) s.padding = number('padding', values.padding, 4, 25) / 100;
  s.glare = values.glare;
  s.cleanBar = values['clean-status-bar'];
  s.panorama = values.panorama;
  if (values.caption !== undefined && values.captions !== undefined) throw new UsageError('Use --caption or --captions, not both.');
  return s;
}

function imageType(bytes) {
  if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function readImages(paths) {
  if (!paths.length) throw new UsageError('Give at least one screenshot (PNG, JPG or WebP).');
  if (paths.length > MAX_IMAGES) throw new UsageError(`A set holds up to ${MAX_IMAGES} screenshots, not ${paths.length}. Run the tool once per set.`);
  return Promise.all(paths.map(async (path) => {
    const buffer = await readFile(path).catch(() => { throw new UsageError(`Cannot read ${path}.`); });
    const mimeType = imageType(buffer);
    if (!mimeType) throw new UsageError(`${path} is not a PNG, JPG or WebP image.`);
    return { name: basename(path), mimeType, buffer };
  }));
}

async function readCaptions(values, count) {
  if (values.caption !== undefined) return Array(count).fill(values.caption);
  if (values.captions === undefined) return [];
  const text = await readFile(values.captions, 'utf8').catch(() => { throw new UsageError(`Cannot read ${values.captions}.`); });
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  if (lines.length > count) throw new UsageError(`${values.captions} has ${lines.length} captions for ${count} image${count === 1 ? '' : 's'}.`);
  return lines;
}

function serve() {
  const server = createServer(async (req, res) => {
    let file;
    try {
      file = resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
    } catch (e) {
      res.writeHead(400).end();
      return;
    }
    if (!file.startsWith(ROOT + sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': CONTENT_TYPES[extname(file)] || 'application/octet-stream' }).end(body);
    } catch (e) {
      res.writeHead(404).end();
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => done(server));
  });
}

async function launch(software) {
  const executablePath = process.env.CHROME_PATH;
  try {
    return await chromium.launch({ ...(executablePath ? { executablePath } : { channel: 'chrome' }), headless: true, args: software ? SOFTWARE_FLAGS : [] });
  } catch (e) {
    throw new Error(executablePath
      ? `Could not start the browser in CHROME_PATH (${executablePath}).`
      : 'Could not start Chrome. Install Google Chrome or set CHROME_PATH to a Chrome or Chromium executable.');
  }
}

async function serveThreeLocally(context) {
  if (!existsSync(THREE_DIR)) return;
  await context.route('**/cdn.jsdelivr.net/**', (route) => {
    const m = /three@[^/]+\/(.*)$/.exec(new URL(route.request().url()).pathname);
    const file = m && resolve(THREE_DIR, m[1]);
    if (!file || !file.startsWith(THREE_DIR + sep) || !existsSync(file)) return route.continue();
    return route.fulfill({ path: file, contentType: 'text/javascript; charset=utf-8' });
  });
}

async function openFrame(browser, port) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await serveThreeLocally(context);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html`);
  await page.waitForFunction(() => window.__mockup && window.__mockup.ready, null, { timeout: 60000 });
  if (await page.evaluate(() => window.__mockup.ready) === false) {
    throw new Error(`Frame could not start: ${await page.evaluate(() => window.__mockup.error)}`);
  }
  return page;
}

async function loadSet(page, images) {
  await page.setInputFiles('#fileInput', images);
  try {
    await page.waitForFunction((n) => { const s = window.__mockup.getState(); return !s.busy && s.shots.length === n; }, images.length, { timeout: 60000 });
  } catch (e) {
    throw new Error('Could not read every image.');
  }
}

async function applySettings(page, s) {
  const call = (name, ...args) => page.evaluate(([n, a]) => window.__mockup[n](...a), [name, args]);
  const state = () => call('getState');
  if (s.look) {
    const look = s.device ? { ...s.look, deviceId: s.device, colorId: undefined } : s.look;
    if (!(await call('applyLook', encodeLook(look)))) throw new UsageError('--look holds no settings Frame can use.');
  } else if (s.device) {
    await call('setDevice', s.device);
  }
  if (s.style || s.clay) await call('setStyle', s.style || 'clay', s.clay);
  const device = DEVICES[(await state()).deviceId];
  if (s.colour !== undefined) {
    const ids = device.colors.map((c) => c.id);
    await call('setColor', oneOf('colour', s.colour, ids));
  }
  if (s.orientation === 'landscape' && !device.supportsLandscape) throw new UsageError(`Landscape is not available for ${device.label}.`);
  if (s.format === STORE_SET && !STORE_SIZES[device.id]) throw new UsageError(`The ${STORE_SET} format is not available for ${device.label}.`);
  if (s.view) await call('setView', s.view);
  if (s.fit) await call('setFit', s.fit);
  if (s.glare) await call('setGlare', true);
  if (s.cleanBar) await call('setCleanBar', true);
  if (s.background) await call('setBackground', s.background);
  if (s.shadow !== undefined) await call('setShadow', s.shadow > 0, s.shadow || (await state()).shadow.intensity);
  if (s.format || s.scale) {
    const current = await state();
    await call('setFormat', s.format || current.format, s.scale || current.scale);
  }
  if (s.padding !== undefined) await call('setPadding', s.padding);
  const lookOrientation = s.look && device.supportsLandscape && ORIENTATIONS.includes(s.look.orientation) ? s.look.orientation : undefined;
  const orientation = s.orientation || lookOrientation;
  if (s.panorama) {
    await call('setPanorama', true);
    if (orientation === 'landscape' || !(await state()).panoramaActive) {
      throw new UsageError('--panorama needs two or more portrait screenshots, a phone and a format without alpha (appstore-iphone, appstore-ipad or store-set).');
    }
  }
  return orientation;
}

async function render(page, out, options) {
  const root = resolve(out);
  await mkdir(root, { recursive: true });
  await page.exposeFunction('frameSave', async (name, data) => {
    const file = resolve(root, ...name.split('/'));
    if (!file.startsWith(root + sep)) throw new Error(`Unexpected file name: ${name}`);
    await mkdir(dirname(file), { recursive: true });
    const bytes = Buffer.from(data, 'base64');
    await writeFile(file, bytes);
    console.log(`${join(out, ...name.split('/'))}  ${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`);
  });
  await page.evaluate((o) => window.__mockup.renderFiles({ ...o, save: (name, data) => window.frameSave(name, data) }), options);
}

async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  } catch (e) {
    throw new UsageError(e.message.split('. ')[0] + '.');
  }
  const { values, positionals } = parsed;
  if (values.help) {
    process.stdout.write(help());
    return;
  }
  const s = settings(values);
  const images = await readImages(positionals);
  const captions = await readCaptions(values, images.length);
  const server = await serve();
  let browser;
  try {
    browser = await launch(values.software);
    const page = await openFrame(browser, server.address().port);
    await loadSet(page, images);
    const orientation = await applySettings(page, s);
    await render(page, values.out, { captions, orientation }).catch((e) => { throw new Error(`Rendering failed: ${message(e)}`); });
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.closeAllConnections();
    server.close();
  }
}

main(process.argv.slice(2)).catch((e) => {
  const usage = e instanceof UsageError;
  console.error(`frame: ${message(e)}`);
  if (usage) console.error('Run frame --help for the options.');
  process.exitCode = usage ? 2 : 1;
});
