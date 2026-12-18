"""Render-test harness for the mockup generator.

Usage: python3 test/shoot.py [--devices a,b] [--views x,y] [--out test/out] [--size 1200x900]
Requires the local http server on :8765 serving the repo root (python3 -m http.server 8765).
cdn.jsdelivr.net three.js requests are routed to local node_modules.
Writes one PNG per device x view plus contact.png, and prints console errors.
"""
import argparse, base64, os, re
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
ap.add_argument('--devices', default='')
ap.add_argument('--views', default='')
ap.add_argument('--colors', default='')
ap.add_argument('--out', default=os.path.join(ROOT, 'test', 'out'))
ap.add_argument('--size', default='1200x900')
ap.add_argument('--ui', action='store_true', help='also save a full-page UI screenshot')
ap.add_argument('--image', default='', help='optional screenshot URL path to load, e.g. /test/sample.png')
ap.add_argument('--query', default='', help='page query string, e.g. debug')
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
W, H = map(int, a.size.split('x'))

def route_cdn(route):
    url = route.request.url
    m = re.search(r'three@[^/]+/(.*)$', url)
    if not m:
        return route.abort()
    path = os.path.join(ROOT, 'node_modules', 'three', m.group(1))
    if not os.path.exists(path):
        print('MISSING local for', url); return route.abort()
    route.fulfill(path=path, content_type='application/javascript')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=[
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.route('**/cdnjs.cloudflare.com/**', lambda r: r.abort())
    pg.goto('http://localhost:8765/index.html' + ('?' + a.query if a.query else ''))
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    if a.image:
        pg.evaluate(f'window.__mockup.loadImageFromURL("{a.image}")')
    if a.ui:
        pg.wait_for_timeout(1500)
        pg.screenshot(path=os.path.join(a.out, 'ui.png'))
    meta = pg.evaluate('window.__mockup.list ? window.__mockup.list() : null')
    devices = [d for d in a.devices.split(',') if d] or (meta or {}).get('devices', [])
    views = [v for v in a.views.split(',') if v] or (meta or {}).get('views', [])
    colors = [c for c in a.colors.split(',') if c]
    print('devices', devices, 'views', views)
    shots = []
    for d in devices:
        pg.evaluate(f'window.__mockup.setDevice("{d}")')
        for c in (colors or [None]):
            if c:
                pg.evaluate(f'window.__mockup.setColor("{c}")')
            for v in views:
                try:
                    pg.evaluate(f'window.__mockup.setView("{v}", {{animate:false}})')
                    url = pg.evaluate(f'window.__mockup.renderToDataURL({W},{H})')
                    fn = os.path.join(a.out, f'{d}__{v}{"__"+c if c else ""}.png')
                    open(fn, 'wb').write(base64.b64decode(url.split(',', 1)[1]))
                    shots.append(fn)
                except Exception as e:
                    errs.append(f'[shot {d}/{v}] {e}')
    b.close()
    if shots:
        from PIL import Image
        cols = max(1, len(views))
        tw, th = 400, 300
        rows = (len(shots) + cols - 1) // cols
        sheet = Image.new('RGB', (tw * cols, th * rows), (230, 230, 230))
        for i, fn in enumerate(shots):
            im = Image.open(fn).convert('RGBA')
            bg = Image.new('RGBA', im.size, (230, 230, 230, 255)); bg.alpha_composite(im)
            im = bg.convert('RGB'); im.thumbnail((tw, th))
            sheet.paste(im, ((i % cols) * tw, (i // cols) * th))
        sheet.save(os.path.join(a.out, 'contact.png'))
        print('wrote', len(shots), 'shots + contact.png')
    print('\n'.join(errs[:40]) or 'no console errors')
