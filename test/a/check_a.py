import json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__('os').environ.get('CHROME_PATH') or None, args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = b.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    pg.goto('http://localhost:8765/test/a/preview.html'); pg.wait_for_function('window.ready')
    for d in ['iphone','android','ipad','macbook','browser']:
        for h in ['#C8553D','#FFFFFF','#101010']:
            print(pg.evaluate(f'colourCheck("{d}","{h}")'))
        print(d, pg.evaluate(f'build("{d}")'))
    print(json.dumps(pg.evaluate('disposeCheck()')))
    try: pg.evaluate('build("nope")')
    except Exception as e: print('unknown ->', str(e).splitlines()[0])
    b.close(); print(errs)
