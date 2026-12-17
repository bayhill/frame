import os, re, base64, io
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    route.fulfill(path=os.path.join(ROOT, 'node_modules', 'three', m.group(1)), content_type='application/javascript')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html?debug')
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    # 1. resize renders synchronously inside the ResizeObserver callback
    r = pg.evaluate("""async () => { const s = window.__stage; const n0 = s.frameCount;
        const done = new Promise(res => { const ro = new ResizeObserver(() => { requestAnimationFrame(() => res(s.frameCount)); }); ro.observe(s.stageEl); });
        s.stageEl.style.width = '700px'; const n1 = await done; return [n0, n1, s.size]; }""")
    print('resize frames', r)
    pg.set_viewport_size({'width': 1000, 'height': 700}); pg.wait_for_timeout(500)
    print('after viewport resize size', pg.evaluate('window.__stage.size'), 'pr', pg.evaluate('window.__stage.renderer.getPixelRatio()'))
    # 2. tiled export context loss -> rejects with context-lost; waiters resolve; restore works
    r = pg.evaluate("""async () => { const s = window.__stage; const ext = s.gl.getExtension('WEBGL_lose_context');
        let first = null;
        const orig = s.renderer.render.bind(s.renderer); let n = 0;
        s.renderer.render = (a, c) => { orig(a, c); if (++n === 3) ext.loseContext(); };
        try { await __mockup.renderToDataURL(5000, 3000); first = 'no error'; } catch (e) { first = e.message; }
        s.renderer.render = orig;
        await new Promise(r => setTimeout(r, 300)); const t0 = performance.now(); await s.nextFrame(); const waited = performance.now() - t0;
        let restored = false; s.glCanvas.addEventListener('webglcontextrestored', () => { restored = performance.now(); }); ext.restoreContext(); await new Promise(r => setTimeout(r, 3000)); window.__restored = restored;
        let second; try { const u = await __mockup.renderToDataURL(400, 300); second = u.length; } catch (e) { second = 'err ' + e.message; }
        return { first, waited: Math.round(waited), second, lost: s.lost, restored: window.__restored }; }""")
    print('context loss', r)
    print('errors', errs)
    b.close()
