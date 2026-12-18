import sys, os, base64, json, time
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import BASE_URL, launch
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
SLAB = {'front':dict(az=0,el=0), 'tilt':dict(az=-26,el=8,roll=-3), 'back':dict(az=150,el=14), 'side':dict(az=90,el=4),
        'hero':dict(az=-32,el=12,roll=-8,fov=24), 'land':dict(az=-26,el=8,roll=-3,landscape=True), 'flat':dict(rx=-90,az=-18,el=58)}
LAP = {'front':dict(az=0,el=5), 'tilt':dict(az=-28,el=12), 'back':dict(az=150,el=20), 'side':dict(az=90,el=6), 'flat':dict(az=-20,el=50), 'iso':dict(az=45,el=30,fov=10)}
COLORS = {'iphone':['natural','silver','black','glacier','burgundy','cosmic-orange','deep-blue'],'android':['graphite','silver','sage'],'ipad':['space-black','silver'],'android-tablet':['hazel','porcelain','rose'],'macbook':['space-black','silver'],'browser':['light','dark']}
args = sys.argv[1:]
devs = args[0].split(',') if args and args[0] else list(COLORS)
views = args[1].split(',') if len(args) > 1 and args[1] else None
cols = args[2].split(',') if len(args) > 2 and args[2] else None
size = int(args[3]) if len(args) > 3 else 900
with sync_playwright() as p:
    b = launch(p)
    pg = b.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(f'[{m.type}] {m.text}') if m.type in ('error','warning') else None)
    pg.on('pageerror', lambda e: errs.append(f'[pageerror] {e}'))
    pg.goto(BASE_URL + '/test/a/preview.html')
    pg.wait_for_function('window.ready', timeout=30000)
    for d in devs:
        vs = LAP if d == 'macbook' else SLAB
        for c in (cols or COLORS[d][:]):
            info = pg.evaluate(f'build("{d}","{c}")')
            print(d, c, json.dumps(info))
            for vn in (views or list(vs)):
                if vn not in vs: continue
                o = dict(vs[vn]); o['w'] = size; o['h'] = size
                t = time.time()
                url = pg.evaluate(f'shot({json.dumps(o)})')
                fn = os.path.join(OUT, f'{d}_{c}_{vn}.png')
                open(fn,'wb').write(base64.b64decode(url.split(',',1)[1]))
                print('  ', fn, f'{time.time()-t:.1f}s')
    b.close()
print('\n'.join(errs[:30]) or 'no console errors')
