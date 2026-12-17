"""Tiled export equals a single-pass export (EXPORT.tile lowered to force tiling)."""
import os, base64, re, io
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
img = lambda u: Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGBA')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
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
