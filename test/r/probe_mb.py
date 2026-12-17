"""Sample MacBook surfaces. python3 test/r/probe_mb.py 'PATCHJSON|-' color view... (view: preset or az,el)"""
import sys, os, base64, re, json, io
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
patch = sys.argv[1]; color = sys.argv[2]; views = sys.argv[3:]
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
PTS = {'palmL': ('inner', [-105, 0.05, 64]), 'palmR': ('inner', [105, 0.05, 64]), 'deckFront': ('inner', [0, 0.05, 106]),
       'deckRear': ('inner', [0, 0.05, -100]), 'lidBack': ('lid', [60, 140, -1.85]), 'frontFace': ('inner', [-60, -5.75, 110.62])}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    if patch != '-':
        pg.evaluate("""async (P) => { const m = await import('./stage.js'); const S = m.STUDIO;
          if (P.cards) for (const [n, o] of Object.entries(P.cards)) { const c = S.cards.find(c => c.name === n); if (c) Object.assign(c, o); else S.cards.push({name:n, ...o}); }
          if (P.shell) Object.assign(S.shell, P.shell); if (P.intensity) S.intensity = P.intensity;
          window.__stage._buildEnvironment(); }""", json.loads(patch))
    pg.evaluate(f"(async()=>{{await __mockup.setDevice('macbook'); await __mockup.setColor('{color}'); await __mockup.setShadow(false); await __mockup.setBackground('transparent');}})()")
    for v in views:
        if ',' in v:
            az, el = v.split(','); pg.evaluate(f'__mockup.setOrbit({az},{el})')
        else:
            pg.evaluate(f'__mockup.setView("{v}")')
        url = pg.evaluate('__mockup.renderToDataURL(1000,1000)')
        pr = pg.evaluate("""(PTS) => { const s = window.__stage; const p = s.targetParams(); s._applyPose(p); s._placeCamera(p, 1000, 1000, 1, p.fov);
            const inner = s.device.group.children[0]; const lid = inner.getObjectByName('lid'); const out = {};
            s.device.group.updateMatrixWorld(true);
            for (const [k, [o, v]] of Object.entries(PTS)) { const obj = o === 'lid' ? lid : inner; const THREE = s.camera.position.constructor;
              const w = obj.localToWorld(new THREE(v[0], v[1], v[2])); const q = w.clone().project(s.camera);
              out[k] = [(q.x * 0.5 + 0.5) * 1000, (1 - (q.y * 0.5 + 0.5)) * 1000]; }
            s._applyPose(s.params); s.invalidate(); return out; }""", PTS)
        im = Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGBA'); px = im.load()
        res = []
        for k, (x, y) in pr.items():
            x, y = int(x), int(y)
            if not (3 <= x < 997 and 3 <= y < 997): continue
            cs = [px[x+i, y+j] for i in range(-2, 3) for j in range(-2, 3)]
            if any(c[3] < 255 for c in cs): res.append(f'{k}=--'); continue
            avg = [sum(c[i] for c in cs)/len(cs) for i in range(3)]
            res.append(f'{k}=#' + ''.join('%02X' % round(a) for a in avg))
        print(f'{color:12s} {v:12s} ' + ' '.join(res))
    b.close()
