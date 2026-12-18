import sys, os
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import launch, new_page, open_app
with sync_playwright() as p:
    b = launch(p)
    pg = new_page(b)
    open_app(pg, 'debug')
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
