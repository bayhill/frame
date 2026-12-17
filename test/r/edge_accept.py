"""REVIEW item 5: with drop shadow on (150%) and transparent bg, all four edge rows are alpha 0."""
import sys, os, base64, re, io
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
img = lambda u: Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGBA')
devs = sys.argv[1].split(',') if len(sys.argv) > 1 else ['iphone', 'android', 'ipad', 'browser']
fails = 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    for d in devs:
        pg.evaluate(f"(async()=>{{await __mockup.setDevice('{d}'); await __mockup.setBackground('transparent'); await __mockup.setShadow(true, 1.5); await __mockup.setFormat('auto', 1);}})()")
        for v in ['front', 'tilt-left', 'tilt-right', 'isometric', 'hero', 'flat']:
            pg.evaluate(f'__mockup.setView("{v}")')
            fr = pg.evaluate('__mockup.getState().frame')
            res = []
            for (W, H) in [(fr['w'] // 2, fr['h'] // 2), (800, 600), (600, 1000)]:
                A = img(pg.evaluate(f'__mockup.renderToDataURL({W},{H})')).getchannel('A')
                e = [max(A.crop(r).get_flattened_data()) for r in [(0, 0, W, 1), (0, H - 1, W, H), (0, 0, 1, H), (W - 1, 0, W, H)]]
                ok = max(e) == 0
                fails += not ok
                res.append(f'{W}x{H} t/b/l/r={e}{"" if ok else " FAIL"}')
            print(f'{d:8s} {v:10s} ' + '  '.join(res))
    b.close()
print('fails', fails)
