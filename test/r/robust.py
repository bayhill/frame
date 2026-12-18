import sys, os
from playwright.sync_api import sync_playwright
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import launch, new_page, open_app
with sync_playwright() as p:
    b = launch(p)
    pg = new_page(b)
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    open_app(pg, 'debug')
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
