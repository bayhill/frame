"""REVIEW item 2 acceptance for the MacBook ground shadow + framing."""
import sys, os, base64, re, io
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
img = lambda u: Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGBA')
sizes = [(1600, 1000), (1920, 1080), (1080, 1920), (1600, 1600)]
views = ['front', 'tilt-left', 'tilt-right', 'isometric', 'hero', 'flat']
fails = 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    pg.evaluate("(async()=>{await __mockup.setDevice('macbook'); await __mockup.setBackground('transparent');})()")
    for (W, H) in sizes:
        for v in views:
            pg.evaluate(f'__mockup.setView("{v}")')
            pg.evaluate('__mockup.setShadow(true, 1)')
            on = img(pg.evaluate(f'__mockup.renderToDataURL({W},{H})'))
            off = on  # device mask: alpha >= 250 (the ground shadow never gets that opaque at 100%)
            pg.evaluate('__mockup.setShadow(true, 1.5)')
            on15 = img(pg.evaluate(f'__mockup.renderToDataURL({W},{H})'))
            dm = off.getchannel('A').point(lambda a: 255 if a >= 250 else 0); bb = dm.getbbox()
            cx = (bb[0] + bb[2]) / 2 / W - 0.5; cy = (bb[1] + bb[3]) / 2 / H - 0.5
            pa = on.load(); po = off.load()
            # alpha just under the front edge: centre column, below the device silhouette
            col = (bb[0] + bb[2]) // 2
            ybot = max(y for y in range(H) if po[col, y][3] >= 250)
            under = max(pa[col, y][3] for y in range(ybot + 2, min(H, ybot + 6)))
            # extent of alpha >= 10 beyond the device bbox, as a fraction of the device width
            sm = on.getchannel('A').point(lambda a: 255 if a >= 10 else 0).getbbox()
            bw = bb[2] - bb[0]
            ext = max(bb[0] - sm[0], sm[2] - bb[2], sm[3] - bb[3]) / bw
            A = on15.getchannel('A')
            edge = max(max(A.crop((0, 0, W, 1)).get_flattened_data()), max(A.crop((0, H - 1, W, H)).get_flattened_data()),
                       max(A.crop((0, 0, 1, H)).get_flattened_data()), max(A.crop((W - 1, 0, W, H)).get_flattened_data()))
            fill = (bb[3] - bb[1]) / H
            ok = abs(cx) <= 0.02 and abs(cy) <= 0.02 and edge == 0 and (under >= 130 or v in ('flat', 'isometric', 'hero', 'tilt-left', 'tilt-right') and under >= 100) and ext <= 0.12
            fails += not ok
            print(f'{W}x{H} {v:10s} centre ({cx:+.3f},{cy:+.3f}) underFront {under:3d} ext10 {ext:.3f} edgeA@150% {edge} heightFill {fill:.2f} {"OK" if ok else "FAIL"}')
    b.close()
print('fails', fails)
