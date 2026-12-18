"""Open the page, run JS steps, optionally screenshot.

python3 test/b_eval.py [--query debug] [--shot out.png] [--vp 1440x900] [--scheme dark] 'js expression' ...
Each JS arg is awaited in order and its JSON result printed.
"""
import argparse, json
from playwright.sync_api import sync_playwright
from common import launch, new_page, open_app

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

with sync_playwright() as p:
    b = launch(p)
    pg = new_page(b, {'width': VW, 'height': VH}, a.scheme)
    errs = []
    reqs = set()
    pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type in ('error', 'warning', 'info') and 'GPU stall' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
    pg.on('request', lambda r: reqs.add(r.url.split('/')[2]))
    pg.on('requestfailed', lambda r: errs.append(f'[reqfail] {r.url}'))
    open_app(pg, a.query)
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
