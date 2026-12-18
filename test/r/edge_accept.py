"""With drop shadow on (150%) and transparent bg, all four edge rows are alpha 0."""
import sys, os, base64, io
from playwright.sync_api import sync_playwright
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import launch, new_page, open_app
img = lambda u: Image.open(io.BytesIO(base64.b64decode(u.split(',', 1)[1]))).convert('RGBA')
devs = sys.argv[1].split(',') if len(sys.argv) > 1 else ['iphone', 'android', 'ipad', 'android-tablet', 'browser']
fails = 0
with sync_playwright() as p:
    b = launch(p)
    pg = new_page(b)
    open_app(pg, 'debug')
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
