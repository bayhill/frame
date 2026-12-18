import os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE_URL = 'http://localhost:8765'
READY_BUDGET = float(os.environ.get('FRAME_READY_BUDGET', '5'))
LAUNCH_ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def launch(p):
    return p.chromium.launch(executable_path=os.environ.get('CHROME_PATH') or None, args=LAUNCH_ARGS)


def route_cdn(route):
    m = re.search(r'three@[^/]+/(.*)$', route.request.url)
    path = m and os.path.join(ROOT, 'node_modules', 'three', m.group(1))
    if not path or not os.path.exists(path):
        return route.abort()
    route.fulfill(path=path, content_type='application/javascript')


def new_page(b, viewport=None, scheme=None):
    ctx = b.new_context(viewport=viewport or {'width': 1440, 'height': 900}, color_scheme=scheme or 'light')
    pg = ctx.new_page()
    pg.route('**/cdn.jsdelivr.net/**', route_cdn)
    return pg


def open_app(pg, query=''):
    pg.goto(BASE_URL + '/index.html' + ('?' + query if query else ''))
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
