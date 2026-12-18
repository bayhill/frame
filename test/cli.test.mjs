import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const BIN = fileURLToPath(new URL('../bin/frame.mjs', import.meta.url));
const LOOK_16_9 = 'v1.eyJkZXZpY2VJZCI6ImlwaG9uZSIsImNvbG9ySWQiOiJuYXR1cmFsIiwic3R5bGUiOiJyZWFsIiwiY2xheUNvbG9yIjoiI0NGQ0JDNCIsInZpZXdJZCI6ImZyb250Iiwib3JpZW50YXRpb24iOiJwb3J0cmFpdCIsImZpdCI6ImZpbGwiLCJnbGFyZSI6ZmFsc2UsImNsZWFuQmFyIjpmYWxzZSwiYmFja2dyb3VuZCI6eyJ0eXBlIjoic29saWQiLCJjb2xvciI6IiMyRjVEN0MiLCJncmFkaWVudElkIjoibWlzdCIsImZyb20iOiIjRjRGM0YwIiwidG8iOiIjRDlERUUyIn0sInNoYWRvdyI6eyJvbiI6dHJ1ZSwiaW50ZW5zaXR5IjoxfSwiZm9ybWF0IjoiMTY6OSIsInNjYWxlIjoxLCJwYWRkaW5nIjowLjEsInVybFRleHQiOiJ5b3VycHJvZHVjdC5jb20iLCJjYXB0aW9uVG9uZSI6ImF1dG8ifQ';
const RENDER_TIMEOUT = 600000;

let dir;

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function solidPNG(w, h, [r, g, b]) {
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) row.set([r, g, b], 1 + x * 3);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w, 0);
  header.writeUInt32BE(h, 4);
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function pngInfo(file) {
  const bytes = readFileSync(file);
  return { w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20), colourType: bytes[25] };
}

function pngPixel(file, x, y) {
  const bytes = readFileSync(file);
  const parts = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at);
    if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const rows = inflateSync(Buffer.concat(parts));
  const row = y * (1 + bytes.readUInt32BE(16) * 3);
  assert.equal(rows[row], 0);
  return Array.from(rows.subarray(row + 1 + x * 3, row + 4 + x * 3));
}

function frame(out, ...args) {
  return spawnSync(process.execPath, [BIN, join(dir, 'home.png'), join(dir, 'settings.png'), '--software', '--out', join(dir, out), ...args], { encoding: 'utf8' });
}

function succeeded(result) {
  assert.equal(result.status, 0, result.stderr);
}

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'frame-cli-'));
  writeFileSync(join(dir, 'home.png'), solidPNG(1206, 2622, [200, 85, 61]));
  writeFileSync(join(dir, 'settings.png'), solidPNG(1206, 2622, [47, 93, 124]));
});

after(() => rmSync(dir, { recursive: true, force: true }));

test('a default run writes one mockup per screenshot', { timeout: RENDER_TIMEOUT }, () => {
  const result = frame('default');
  succeeded(result);
  assert.deepEqual(readdirSync(join(dir, 'default')).sort(), ['01-home.png', '02-settings.png']);
  assert.equal(result.stdout.trim().split('\n').length, 2);
  for (const name of ['01-home.png', '02-settings.png']) {
    const { w, h } = pngInfo(join(dir, 'default', name));
    assert.equal(h, 3200);
    assert.ok(w < h, `${name} is ${w}x${h}`);
  }
});

test('an App Store format writes its size without an alpha channel', { timeout: RENDER_TIMEOUT }, () => {
  succeeded(frame('appstore', '--format', 'appstore-iphone'));
  for (const name of ['01-home.png', '02-settings.png']) {
    assert.deepEqual(pngInfo(join(dir, 'appstore', name)), { w: 1320, h: 2868, colourType: 2 });
  }
});

test('the store set writes a folder per size', { timeout: RENDER_TIMEOUT }, () => {
  succeeded(frame('store', '--device', 'iphone', '--format', 'store-set'));
  const folders = readdirSync(join(dir, 'store')).sort();
  assert.deepEqual(folders, ['iphone-6.3in-1206x2622', 'iphone-6.5in-1284x2778', 'iphone-6.9in-1320x2868']);
  for (const folder of folders) {
    const [w, h] = folder.split('-').pop().split('x').map(Number);
    assert.deepEqual(readdirSync(join(dir, 'store', folder)).sort(), ['01-home.png', '02-settings.png']);
    for (const name of ['01-home.png', '02-settings.png']) {
      assert.deepEqual(pngInfo(join(dir, 'store', folder, name)), { w, h, colourType: 2 });
    }
  }
});

test('a panorama carries the devices across the seam between two frames', { timeout: RENDER_TIMEOUT }, () => {
  succeeded(frame('joined', '--format', 'appstore-iphone', '--background', 'FFFFFF', '--shadow', '0', '--panorama'));
  const home = join(dir, 'joined', '01-home.png'), settings = join(dir, 'joined', '02-settings.png');
  for (const file of [home, settings]) assert.deepEqual(pngInfo(file), { w: 1320, h: 2868, colourType: 2 });
  assert.deepEqual([pngPixel(home, 0, 1434), pngPixel(settings, 1319, 1434)], [[255, 255, 255], [255, 255, 255]]);
  for (const pixel of [pngPixel(home, 1319, 1434), pngPixel(settings, 0, 1434)]) assert.notDeepEqual(pixel, [255, 255, 255]);
  const refused = frame('refused', '--panorama');
  assert.equal(refused.status, 2, refused.stderr);
  assert.match(refused.stderr, /^frame: --panorama needs/);
});

test('a look link from the page applies its settings', { timeout: RENDER_TIMEOUT }, () => {
  succeeded(frame('look', '--look', `http://localhost:8765/index.html#look=${LOOK_16_9}`));
  for (const name of ['01-home.png', '02-settings.png']) {
    const { w, h } = pngInfo(join(dir, 'look', name));
    assert.deepEqual([w, h], [1920, 1080]);
  }
});

test('invalid arguments exit with code 2', () => {
  for (const args of [['--bogus'], ['--view', 'sideways'], ['--shadow', '3'], ['--look', 'v1.nonsense']]) {
    const result = frame('invalid', ...args);
    assert.equal(result.status, 2, `${args.join(' ')}: ${result.stderr}`);
    assert.match(result.stderr, /^frame: /);
  }
});
