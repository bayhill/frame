import json, os, sys
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import BASE_URL, launch
with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto(BASE_URL + '/test/a/preview.html'); pg.wait_for_function('window.ready')
    for d in ['iphone','android','ipad','android-tablet','macbook','browser']:
        for h in ['#C8553D','#FFFFFF','#101010']:
            print(pg.evaluate(f'colourCheck("{d}","{h}")'))
        print(d, pg.evaluate(f'build("{d}")'))
    print(json.dumps(pg.evaluate('disposeCheck()')))
    try: pg.evaluate('build("nope")')
    except Exception as e: print('unknown ->', str(e).splitlines()[0])
    b.close(); print(errs)
