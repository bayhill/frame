"""Rendering-engineer harness. python3 test/r/shoot_r.py OUTDIR 'dev:color:view[:bg[:WxH[:extra]]]' ...
bg: t (transparent), hex without # (solid), g:mist (gradient). view may be orbit:az,el.
extra: s0 (shadow off), s150 (strength 1.5). Writes PNGs + sheet.png (each on its bg).
"""
import sys, os, base64, re, json
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
out = sys.argv[1]; specs = sys.argv[2:]
os.makedirs(out, exist_ok=True)
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    if not m: return route.abort()
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    files = []
    for s in specs:
        parts = s.split(':')
        d, c, v = parts[0], parts[1], parts[2]
        bg = parts[3] if len(parts) > 3 else 'F4F3F0'
        size = parts[4] if len(parts) > 4 and parts[4] else '1000x1000'
        extra = parts[5] if len(parts) > 5 else ''
        W, H = map(int, size.split('x'))
        js = [f'await __mockup.setDevice("{d}")']
        if c: js.append(f'await __mockup.setColor("{c}")')
        if v.startswith('orbit'):
            az, el = v.split('=')[1].split(',')
            js.append(f'await __mockup.setOrbit({az},{el})')
        else:
            js.append(f'await __mockup.setView("{v}")')
        if bg == 't': js.append("await __mockup.setBackground('transparent')")
        elif bg.startswith('g='): js.append(f"await __mockup.setBackground({{gradient:'{bg[2:]}'}})")
        else: js.append(f"await __mockup.setBackground('#{bg}')")
        if extra == 's0': js.append('await __mockup.setShadow(false)')
        elif extra.startswith('s'): js.append(f'await __mockup.setShadow(true,{int(extra[1:])/100})')
        else: js.append('await __mockup.setShadow(true,1)')
        js.append(f'return await __mockup.renderToDataURL({W},{H})')
        try:
            url = pg.evaluate('(async () => {' + ';'.join(js) + '})()')
        except Exception as e:
            errs.append(f'{s}: {e}'); continue
        fn = os.path.join(out, re.sub(r'[^a-zA-Z0-9_.=,-]+', '_', s) + '.png')
        open(fn, 'wb').write(base64.b64decode(url.split(',', 1)[1]))
        files.append(fn); print(fn)
    b.close()
if files:
    tw = 420
    ims = []
    for f in files:
        im = Image.open(f).convert('RGBA')
        bg = Image.new('RGBA', im.size, (200, 200, 200, 255)); bg.alpha_composite(im)
        im = bg.convert('RGB'); im.thumbnail((tw, tw)); ims.append(im)
    cols = min(4, len(ims)); rows = (len(ims) + cols - 1) // cols
    th = max(i.size[1] for i in ims)
    sheet = Image.new('RGB', (tw * cols, th * rows), (128, 128, 128))
    for i, im in enumerate(ims): sheet.paste(im, ((i % cols) * tw, (i // cols) * th))
    sheet.save(os.path.join(out, 'sheet.png'))
print('\n'.join(errs) or 'no errors')
