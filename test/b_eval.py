"""Engineer B helper: open the page, run JS steps, optionally screenshot.

python3 test/b_eval.py [--query debug] [--shot out.png] [--vp 1440x900] [--scheme dark] 'js expression' ...
Each JS arg is awaited in order and its JSON result printed.
"""
import argparse, json, os, re
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ap = argparse.ArgumentParser()
ap.add_argument('--query', default='')
ap.add_argument('--shot', default='')
ap.add_argument('--vp', default='1440x900')
ap.add_argument('--scheme', default='light')
ap.add_argument('--full', action='store_true')
ap.add_argument('--wait', type=int, default=300)
ap.add_argument('js', nargs='*')
a = ap.parse_args()
VW, VH = map(int, a.vp.split('x'))

def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    if not m:
        return route.abort()
    path = os.path.join(ROOT, 'node_modules', 'three', m.group(1))
    if not os.path.exists(path):
        return route.abort()
    route.fulfill(path=path, content_type='application/javascript')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=[
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': VW, 'height': VH}, color_scheme=a.scheme)
    pg = ctx.new_page()
    errs = []
    reqs = set()
    pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning', 'info') and 'GPU stall' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
    pg.on('request', lambda r: reqs.add(r.url.split('/')[2]))
    pg.on('requestfailed', lambda r: errs.append(f'[reqfail] {r.url}'))
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    pg.goto('http://localhost:8765/index.html' + ('?' + a.query if a.query else ''))
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    for js in a.js:
        try:
            r = pg.evaluate(f'(async () => {{ return {js}; }})()')
            s = json.dumps(r)
            print('>', js[:80], '=>', s[:600])
        except Exception as e:
            print('>', js[:80], 'ERROR', str(e)[:400])
    pg.wait_for_timeout(a.wait)
    if a.shot:
        pg.screenshot(path=a.shot, full_page=a.full)
    b.close()
    print('hosts:', sorted(reqs))
    print('\n'.join(errs[:30]) or 'no console errors')
