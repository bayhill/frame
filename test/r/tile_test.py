"""Tiled export equals a single-pass export (EXPORT.tile lowered to force tiling)."""
import sys, os, base64, io
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import launch, new_page, open_app
img = lambda u: Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGBA')
with sync_playwright() as p:
    b = launch(p)
    pg = new_page(b)
    open_app(pg, 'debug')
    for d, v, bg in [('iphone', 'tilt-left', 'transparent'), ('macbook', 'front', '#F4F3F0')]:
        pg.evaluate(f"(async()=>{{await __mockup.setDevice('{d}'); await __mockup.setView('{v}'); await __mockup.setBackground('{bg}'); await __mockup.setShadow(true,1);}})()")
        a = img(pg.evaluate('__mockup.renderToDataURL(1000, 900)'))
        pg.evaluate("(async()=>{ const m = await import('./stage.js'); m.EXPORT.tile = 384; })()")
        t = img(pg.evaluate('__mockup.renderToDataURL(1000, 900)'))
        pg.evaluate("(async()=>{ const m = await import('./stage.js'); m.EXPORT.tile = 2048; })()")
        diff = ImageChops.difference(a, t)
        hist = [0]*256
        for px in diff.get_flattened_data():
            hist[max(px)] += 1
        n = sum(hist); big = sum(hist[9:])
        print(d, v, 'max diff', max(i for i in range(256) if hist[i]), 'pixels >8:', big, 'of', n)
        diff.point(lambda x: min(255, x * 20)).convert('RGB').save(__import__('os').path.join(__import__('tempfile').gettempdir(), f'tile_diff_{d}.png'))
    b.close()
