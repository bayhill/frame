import os, re, json
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    pg.evaluate("""() => { const s = window.__stage; const orig = s.onOrbitEnd; window.__log = [];
      s.onOrbitEnd = () => { window.__log.push(['end', performance.now(), s.params.az]); orig(); };
      window.addEventListener('pointerup', () => window.__log.push(['up', performance.now(), s.params.az]), true);
      const f = s._frame.bind(s); s._frame = (t) => { f(t); window.__log.push(['frame', performance.now(), s.params.az]); }; }""")
    box = pg.locator('#gl').bounding_box()
    cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    for speed in ('fast', 'slow'):
        pg.evaluate('window.__log = []')
        pg.mouse.move(cx, cy); pg.mouse.down()
        steps = 5 if speed == 'fast' else 30
        for i in range(steps):
            pg.mouse.move(cx + (i + 1) * (160 / steps), cy, steps=1); pg.wait_for_timeout(16 if speed == 'fast' else 30)
        pg.mouse.up()
        pg.wait_for_timeout(2500)
        log = pg.evaluate('window.__log')
        up = next(t for k, t, a in log if k == 'up')
        end = [ (t, a) for k, t, a in log if k == 'end']
        frames = [(t, a) for k, t, a in log if k == 'frame' and t > up]
        last = frames[-1] if frames else None
        print(speed, 'orbitEnd after up: %s ms' % [round(t - up) for t, a in end], 'az at end', [round(a, 3) for t, a in end], 'last frame after up %d ms az %.3f' % (last[0] - up, last[1]) if last else '', 'frames after up', len(frames))
    b.close()
