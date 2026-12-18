"""Automated acceptance checks.
python3 test/b_accept.py [--query debug] [--quick]
"""
import argparse, base64, io, sys, time
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFilter
from common import READY_BUDGET, launch, new_page, open_app

ap = argparse.ArgumentParser()
ap.add_argument('--query', default='')
ap.add_argument('--quick', action='store_true')
a = ap.parse_args()

def img(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGBA')

results = []
def check(name, ok, info=''):
    results.append((name, ok))
    print(('PASS ' if ok else 'FAIL ') + name + ('  ' + str(info) if info else ''))

FLAT = """(hex, w=600, h=1300) => { const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d');
 x.fillStyle=hex; x.fillRect(0,0,w,h); return c.toDataURL('image/png'); }"""
SPLIT = """() => { const c=document.createElement('canvas'); c.width=1600; c.height=740; const x=c.getContext('2d');
 x.fillStyle='#FF0000'; x.fillRect(0,0,800,740); x.fillStyle='#0000FF'; x.fillRect(800,0,800,740); return c.toDataURL('image/png'); }"""

def bbox_alpha(im, thr=128):
    al = im.getchannel('A').point(lambda v: 255 if v > thr else 0)
    return al.getbbox()

with sync_playwright() as p:
    b = launch(p)
    pg = new_page(b)
    errs, hosts = [], set()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: hosts.add(r.url.split('/')[2]))
    pg.on('requestfailed', lambda r: errs.append('failed ' + r.url))
    t0 = time.time()
    open_app(pg, a.query)
    dt = time.time() - t0
    ev = lambda js: pg.evaluate(f'(async () => {{ return {js}; }})()')
    check(f'1 ready <{READY_BUDGET:g}s, no errors, hosts', dt < READY_BUDGET and not errs and hosts <= {'cdn.jsdelivr.net', 'localhost:8765'}, f'{dt:.2f}s {sorted(hosts)} {errs[:3]}')

    meta = ev('__mockup.list()')
    devices, views = meta['devices'], meta['views']
    ev('__mockup.setShadow(false)')
    ev("__mockup.setBackground('transparent')")
    # 2
    bad = []
    for d in devices:
        ev(f'__mockup.setDevice("{d}")')
        for v in (views if not a.quick else ['front', 'isometric']):
            ev(f'__mockup.setView("{v}")')
            ev('__mockup.setShadow(false)')
            im = img(ev('__mockup.renderToDataURL(800,600)'))
            c = im.getpixel((400, 300))[3]
            corners = [im.getpixel(xy)[3] for xy in [(0, 0), (799, 0), (0, 599), (799, 599)]]
            if c != 255 or any(corners):
                bad.append((d, v, c, corners))
    check('2 centre opaque, corners clear', not bad, bad[:5])

    # 6 framing at 1600x1200
    bad = []
    for d in devices:
        ev(f'__mockup.setDevice("{d}")')
        ev('__mockup.setShadow(false)'); ev('__mockup.setPadding(0.10)')
        for v in (views if not a.quick else ['front', 'hero']):
            ev(f'__mockup.setView("{v}")')
            im = img(ev('__mockup.renderToDataURL(1600,1200)'))
            bb = bbox_alpha(im)
            st = ev('__mockup.getState().params')
            pad = st['padding'] * 1200
            L, T, R, B = pad, pad, 1600 - pad, 1200 - pad
            x0, y0, x1, y1 = bb
            cross = x0 < L - 2 or y0 < T - 2 or x1 > R + 2 or y1 > B + 2
            touchx = abs(x0 - L) < 0.03 * 1600 and abs(x1 - R) < 0.03 * 1600
            touchy = abs(y0 - T) < 0.03 * 1200 and abs(y1 - B) < 0.03 * 1200
            cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
            centred = abs(cx - 800) < 0.015 * 1600 and abs(cy - 600) < 0.015 * 1200
            if cross or not (touchx or touchy) or not centred:
                bad.append((d, v, bb, round(pad), 'cross' if cross else '', 'notouch' if not (touchx or touchy) else '', 'offc' if not centred else ''))
    check('6 framing', not bad, bad[:8])

    # 3 colour accuracy and 4 glare alpha
    bad = []
    for d in devices:
        ev(f'__mockup.setDevice("{d}")')
        ev('__mockup.setView("front")'); ev('__mockup.setShadow(false)')
        for hexc in ['#C8553D', '#FFFFFF', '#101010']:
            url = pg.evaluate(f'({FLAT})("{hexc}")')
            ev(f'__mockup.loadImageFromURL("{url}")')
            ev('__mockup.setFit("fill")'); ev('__mockup.setGlare(false)')
            im = img(ev('__mockup.renderToDataURL(800,600)'))
            tgt = tuple(int(hexc[i:i + 2], 16) for i in (1, 3, 5))
            px = im.load()
            # find matching pixels near centre, take centroid
            xs = ys = n = 0
            for y in range(0, 600, 3):
                for x in range(0, 800, 3):
                    r, g, bb_, al = px[x, y]
                    if al == 255 and max(abs(r - tgt[0]), abs(g - tgt[1]), abs(bb_ - tgt[2])) <= 2:
                        xs += x; ys += y; n += 1
            if n < 100:
                bad.append((d, hexc, 'no match', n)); continue
            cx, cy = xs // n, ys // n
            worst = 0
            for y in range(cy - 2, cy + 3):
                for x in range(cx - 2, cx + 3):
                    r, g, bb_, al = px[x, y]
                    worst = max(worst, abs(r - tgt[0]), abs(g - tgt[1]), abs(bb_ - tgt[2]), 255 - al)
            if worst > 2:
                bad.append((d, hexc, worst, px[cx, cy]))
            if hexc == '#C8553D':
                ev('__mockup.setGlare(true)')
                im2 = img(ev('__mockup.renderToDataURL(800,600)'))
                if im2.getpixel((cx, cy))[3] != 255:
                    bad.append((d, 'glare alpha', im2.getpixel((cx, cy))))
                ev('__mockup.setGlare(false)')
    check('3/4 colour accuracy + glare alpha', not bad, bad[:6])
    ev('__mockup.clearImage()')

    # 5 shadow
    bad = []
    for d in ['iphone', 'ipad', 'android-tablet', 'browser']:
        ev(f'__mockup.setDevice("{d}")'); ev('__mockup.setView("front")')
        ev('__mockup.setShadow(false)')
        off = img(ev('__mockup.renderToDataURL(800,600)'))
        ev('__mockup.setShadow(true, 1)')
        on = img(ev('__mockup.renderToDataURL(800,600)'))
        x0, y0, x1, y1 = bbox_alpha(off, 0)
        below = on.getpixel(((x0 + x1) // 2, min(599, y1 + 6)))[3]
        if below == 0:
            bad.append((d, 'no shadow below'))
        # stray low alpha far from silhouette
        A = off.getchannel('A')
        from PIL import ImageFilter
        sil = A.point(lambda v: 255 if v > 0 else 0).filter(ImageFilter.MaxFilter(13))
        low = A.point(lambda v: 255 if 1 <= v <= 40 else 0)
        from PIL import ImageChops
        stray = ImageChops.subtract(low, sil).getbbox()
        if stray:
            bad.append((d, 'stray', stray))
    check('5 shadow', not bad, bad)

    # 7 orientation
    ev('__mockup.setDevice("iphone")')
    ev('__mockup.setShadow(false)')
    ev('__mockup.setView("landscape")')
    im = img(ev('__mockup.renderToDataURL(1200,800)'))
    x0, y0, x1, y1 = bbox_alpha(im)
    wide = (x1 - x0) > (y1 - y0)
    url = pg.evaluate(f'({SPLIT})()')
    ev(f'__mockup.loadImageFromURL("{url}")')
    st = ev('__mockup.getState()')
    im = img(ev('__mockup.renderToDataURL(1200,800)'))
    l = im.getpixel((int(x0 + (x1 - x0) * 0.3), 400)); r = im.getpixel((int(x0 + (x1 - x0) * 0.7), 400))
    check('7 landscape', wide and l[0] > 200 and l[2] < 60 and r[2] > 200 and r[0] < 60, (st['orientation'], (x0, y0, x1, y1), l, r))

    # 8 fit modes
    ev('__mockup.setOrientation("portrait")')
    url = pg.evaluate(f'({FLAT})("#FF0000", 1000, 1000)')
    ev(f'__mockup.loadImageFromURL("{url}")')
    st = ev('__mockup.getState()')
    notice = ev('!document.getElementById("aspectNotice").hidden')
    ev('__mockup.setFit("fill")')
    check('8 mismatch notice shown', notice and st['mismatch'] > 0.03, (st['orientation'], st['mismatch']))
    ev('__mockup.clearImage()')

    # 9 idle
    f0 = ev('__mockup.getState().frameCount')
    pg.wait_for_timeout(2000)
    f1 = ev('__mockup.getState().frameCount')
    check('9 idle', f0 == f1, (f0, f1))

    # 10 huge
    try:
        ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("tilt-left")')
        t = time.time()
        im = img(ev('__mockup.renderToDataURL(6400,4800)'))
        ok = abs(im.size[0] / im.size[1] - 4 / 3) < 0.01
        lost = ev('document.getElementById("gl").getContext("webgl2").isContextLost()')
        check('10 big export', ok and not lost, (im.size, f'{time.time() - t:.1f}s'))
    except Exception as e:
        check('10 big export', False, str(e)[:200])

    # 11 solid
    ev('__mockup.setBackground("#2F5D7C")')
    im = img(ev('__mockup.renderToDataURL(800,600)'))
    cs = [im.getpixel(xy) for xy in [(0, 0), (799, 0), (0, 599), (799, 599)]]
    check('11 solid bg', all(c == (0x2F, 0x5D, 0x7C, 255) for c in cs), cs)
    ev("__mockup.setBackground('transparent')")
    ev('__mockup.setShadow(true, 1)')

    # 12 a dropped screenshot moves to the device it fits, and Undo puts the old one back
    def add_file(w, h, bars=False, corners=0, tag=''):
        im = Image.new('RGB', (w, h), '#FFFFFF')
        u = w / 100
        if bars:  # a status bar (time left, icons right), then content
            for x0, x1 in [(11, 18), (78, 82), (88, 92)]:
                im.paste('#000000', (int(x0 * u), int(6.8 * u), int(x1 * u), int(9.6 * u)))
            im.paste('#C8553D', (int(5 * u), int(24 * u), int(95 * u), int(60 * u)))
        if corners:
            mask = Image.new('L', (w, h), 0)
            ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), corners, fill=255)
            im.putalpha(mask)
        buf = io.BytesIO(); im.save(buf, 'PNG')
        name = f'{w}x{h}{"-round" if corners else ""}{tag}.png'
        pg.set_input_files('#fileInput', {'name': name, 'mimeType': 'image/png', 'buffer': buf.getvalue()})
        pg.wait_for_function('n => { const i = __mockup.getState().image; return i && i.name === n; }', arg=name)
        pg.wait_for_timeout(600)
    bad = []
    for start, size, want in [('iphone', (3024, 1964), 'macbook'), ('ipad', (1179, 2556), 'iphone'),
                              ('ipad', (1080, 2400), 'android'), ('iphone', (2064, 2752), 'ipad'), ('iphone', (1000, 1000), 'iphone'),
                              ('iphone', (1200, 1920), 'android-tablet'), ('iphone', (1600, 2560), 'android-tablet'),
                              ('ipad', (1200, 1920), 'android-tablet'), ('android-tablet', (2064, 2752), 'ipad'),
                              ('android-tablet', (1668, 2420), 'ipad'), ('ipad', (2064, 2752), 'ipad'),
                              ('iphone', (1440, 900), 'macbook'), ('iphone', (2880, 1800), 'macbook'), ('iphone', (3024, 1890), 'macbook'),
                              ('iphone', (2560, 1600), 'macbook'), ('ipad', (1440, 900), 'ipad'), ('android-tablet', (1440, 900), 'android-tablet'),
                              ('iphone', (1080, 1920), 'iphone'), ('android', (1080, 1920), 'android'), ('iphone', (750, 1334), 'iphone')]:
        ev('__mockup.clearImage()'); ev(f'__mockup.setDevice("{start}")')
        add_file(*size)
        got = ev('__mockup.getState().deviceId')
        if got != want:
            bad.append((start, size, got))
    ev('__mockup.clearImage()'); ev('__mockup.setDevice("iphone")'); ev('__mockup.setColor("burgundy")'); ev('__mockup.setView("hero")')
    add_file(3024, 1964)
    pg.click('#toast button'); pg.wait_for_timeout(600)
    st = ev('__mockup.getState()')
    if (st['deviceId'], st['colorId'], st['viewId']) != ('iphone', 'burgundy', 'hero'):
        bad.append(('undo', st['deviceId'], st['colorId'], st['viewId']))
    ev('__mockup.clearImage()'); ev('__mockup.setDevice("iphone")')
    pg.click('#devices [data-device="ipad"]'); pg.wait_for_timeout(600)
    for tag in ['-a', '-b']:
        ev('__mockup.clearImage()')
        add_file(1200, 1920, tag=tag)
        st = ev('__mockup.getState()')
        if st['deviceId'] != 'ipad' or len(st['shots']) != 1:
            bad.append(('picked by hand', tag, st['deviceId'], st['shots']))
    check('12 moves to the fitting device, undo', not bad, bad)

    # 13 clean status bar: only the top strip changes, and off is the untouched image
    from PIL import ImageChops
    ev('__mockup.clearImage()'); ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")'); ev('__mockup.setShadow(false)')
    add_file(1206, 2622, bars=True)
    shot = lambda: img(ev('__mockup.renderToDataURL(700,1400)'))
    offered = ev('__mockup.getState().canCleanBar')
    off = shot(); ev('__mockup.setCleanBar(true)'); on = shot(); ev('__mockup.setCleanBar(false)'); off2 = shot()
    bb = ImageChops.difference(off.convert('RGB'), on.convert('RGB')).getbbox()
    add_file(1179, 2556, bars=True, corners=14)
    rounded = ev('__mockup.getState().canCleanBar')
    url = pg.evaluate(f'({FLAT})("#C8553D", 1206, 2622)')
    ev(f'__mockup.loadImageFromURL("{url}")')
    check('13 clean status bar', offered and rounded and off.tobytes() == off2.tobytes() and bool(bb) and bb[3] < 1400 * 0.17
          and not ev('__mockup.getState().canCleanBar'), (offered, rounded, bb))

    # 14 glare mirrors the studio: it moves with the camera, and off is the untouched image
    url = pg.evaluate(f'({FLAT})("#14161B", 1206, 2622)')
    ev(f'__mockup.loadImageFromURL("{url}")')
    def glare_map(az):
        ev(f'__mockup.setOrbit({az}, 6)'); ev('__mockup.setGlare(false)'); a0 = shot()
        ev('__mockup.setGlare(true)'); g = shot(); ev('__mockup.setGlare(false)')
        same = a0.tobytes() == shot().tobytes()
        d = ImageChops.difference(a0.convert('RGB'), g.convert('RGB')).convert('L')
        lit = d.point(lambda v: 255 if v > 24 else 0).resize((70, 140))
        return same, sum(lit.histogram()[128:]), g.getchannel('A').tobytes() == a0.getchannel('A').tobytes()
    g = [glare_map(az) for az in (0, -28, 28)]
    check('14 glare follows the camera', all(s and al for s, _, al in g) and g[1][1] > 1.5 * max(1, g[0][1]) and g[2][1] > 1.5 * max(1, g[0][1]), g)
    ev('__mockup.clearImage()')

    # 15 a full-screen Mac window (16:10, below the notch) keeps its left and right edges
    ev('__mockup.setDevice("macbook")'); ev('__mockup.setView("front")')
    im = Image.new('RGB', (3024, 1890), '#F4F3F0')
    im.paste('#FF0000', (0, 0, 30, 1890)); im.paste('#0000FF', (2994, 0, 3024, 1890))
    buf = io.BytesIO(); im.save(buf, 'PNG')
    ev(f"__mockup.loadImageFromURL('data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}')")
    out = img(ev('__mockup.renderToDataURL(1400,1100)')).convert('RGB')
    row = [out.getpixel((x, 400)) for x in range(1400)]
    reds = sum(1 for r, g, b_ in row if r > 220 and g < 40 and b_ < 40)
    blues = sum(1 for r, g, b_ in row if b_ > 220 and r < 40 and g < 40)
    check('15 full-screen Mac window uncut', reds >= 5 and blues >= 5 and ev('document.getElementById("aspectNotice").hidden'), (reds, blues))
    ev('__mockup.clearImage()')

    # 16 several screenshots share one look and download as one ZIP
    import zipfile
    ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")'); ev('__mockup.setFormat("auto", 1)')
    cols = ['#C8553D', '#2F5D7C', '#6B8F71']
    files = []
    for i, c in enumerate(cols):
        buf = io.BytesIO(); Image.new('RGB', (1206, 2622), c).save(buf, 'PNG')
        files.append({'name': f'shot {i}.png', 'mimeType': 'image/png', 'buffer': buf.getvalue()})
    pg.set_input_files('#fileInput', files)
    pg.wait_for_function('() => __mockup.getState().shots.length === 3')
    pg.wait_for_timeout(600)
    with pg.expect_download(timeout=120000) as dl:
        pg.click('#downloadAllBtn')
    z = zipfile.ZipFile(dl.value.path())
    bad = [] if z.testzip() is None else ['crc']
    for n, c in zip(z.namelist(), cols):
        im = Image.open(io.BytesIO(z.read(n))).convert('RGB')
        if im.size[1] != 1600 or '#%02X%02X%02X' % im.getpixel((im.size[0] // 2, 800)) != c:
            bad.append((n, im.size, im.getpixel((im.size[0] // 2, 800))))
    pg.wait_for_function('() => !document.getElementById("downloadAllBtn").disabled')
    st = ev('__mockup.getState()')
    check('16 set downloads as one ZIP', not bad and z.namelist() == ['01-shot 0.png', '02-shot 1.png', '03-shot 2.png']
          and st['image']['name'] == 'shot 0.png' and st['openBitmaps'] == 1, (dl.value.suggested_filename, bad, st['openBitmaps']))
    ev('__mockup.clearImage()'); ev('__mockup.setShadow(true, 1)')

    files = []
    for i in range(4):
        buf = io.BytesIO(); Image.new('RGB', (1206, 2622), '#%02X8040' % (i * 40)).save(buf, 'PNG')
        files.append({'name': f'set {i}.png', 'mimeType': 'image/png', 'buffer': buf.getvalue()})
    pg.set_input_files('#fileInput', files)
    pg.wait_for_function('() => { const s = __mockup.getState(); return s.shots.length === 4 && s.image && s.image.name === "set 0.png"; }')
    pg.wait_for_timeout(600)
    pg.dblclick('#removeBtn')
    pg.wait_for_timeout(1200)
    st = ev('__mockup.getState()')
    check('17 double-click on Remove removes one screenshot', len(st['shots']) == 3 and st['image'] is not None
          and st['image']['name'] in st['shots'], (st['shots'], st['image']))
    ev('__mockup.clearImage()')

    ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("isometric")')
    pg.click('#views [data-view=free]')
    pg.wait_for_function('() => JSON.parse(localStorage.getItem("frame.v1") || "{}").viewId === "free"')
    pg.reload()
    pg.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
    pg.evaluate('window.__mockup.ready')
    st = ev('__mockup.getState()')
    check('18 free orbit comes back as its view after reload', (st['viewId'], st['lastPreset']) == ('isometric', 'isometric'), (st['viewId'], st['lastPreset']))
    ev('__mockup.setView("front")'); ev('__mockup.setShadow(true, 1)')

    def download():
        with pg.expect_download(timeout=120000) as dl:
            pg.click('#downloadBtn')
        pg.wait_for_function('() => !document.getElementById("downloadBtn").disabled')
        return Image.open(dl.value.path())
    ev('__mockup.setFormat("appstore-iphone", 1)'); ev("__mockup.setBackground('transparent')")
    bg = ev('__mockup.getState().background.type')
    locked = ev('document.querySelector("#bgSeg [data-bg=transparent]").disabled')
    store = download()
    ref = img(ev('__mockup.renderToDataURL(1320, 2868)')).convert('RGB')
    same = store.mode == 'RGB' and store.size == (1320, 2868) and ImageChops.difference(store.convert('RGB'), ref).getbbox() is None
    ev('__mockup.setFormat("auto", 1)'); ev("__mockup.setBackground('transparent')"); ev('__mockup.setShadow(false)')
    auto = download()
    corners = [auto.convert('RGBA').getpixel(xy)[3] for xy in [(0, 0), (auto.size[0] - 1, 0), (0, auto.size[1] - 1), (auto.size[0] - 1, auto.size[1] - 1)]]
    ev('__mockup.setShadow(true, 1)')
    check('19 App Store sizes download without alpha', bg == 'solid' and locked and same and auto.mode == 'RGBA' and not any(corners),
          (bg, locked, store.mode, store.size, same, auto.mode, corners))

    def bg_corners():
        im = img(ev('__mockup.renderToDataURL(800, 600)'))
        return [im.getpixel(xy) for xy in [(0, 0), (799, 0), (0, 599), (799, 599)]]
    try:
        ev("__mockup.setBackground({ from: '#3A6B4C', to: '#3A6B4C' })")
        custom = bg_corners()
        preview = ev('getComputedStyle(document.getElementById("frameBg")).backgroundImage')
        ev("__mockup.setBackground({ gradient: 'night' })")
        night = bg_corners()
        ok = (all(c == (0x3A, 0x6B, 0x4C, 255) for c in custom) and preview.count('rgb(58, 107, 76)') == 2
              and max(abs(x - y) for x, y in zip(night[0], (0x2B, 0x2E, 0x36, 255))) <= 2
              and max(abs(x - y) for x, y in zip(night[3], (0x12, 0x13, 0x16, 255))) <= 2)
        check('20 custom gradient colours', ok, (custom, preview, night[0], night[3]))
    except Exception as e:
        check('20 custom gradient colours', False, str(e)[:200])
    ev("__mockup.setBackground({ gradient: 'mist' })"); ev("__mockup.setBackground('transparent')")

    def mask(im, test, every):
        bands = [b.point(lambda v: 255 if test(v) else 0) for b in im.convert('RGB').split()]
        join = ImageChops.darker if every else ImageChops.lighter
        return join(join(bands[0], bands[1]), bands[2])
    def ink_groups(m, gap=10):
        out = []
        for y in range(m.size[1]):
            if not m.crop((0, y, m.size[0], y + 1)).getbbox(): continue
            if out and y - out[-1][1] <= gap: out[-1][1] = y
            else: out.append([y, y])
        return out
    def box(m, y0, y1):
        b = m.crop((0, y0, m.size[0], y1 + 1)).getbbox()
        return (b[0], y0 + b[1], b[2], y0 + b[3]) if b else None
    try:
        ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")'); ev('__mockup.setFormat("16:9", 1)')
        ev('__mockup.setBackground("#FFFFFF")'); ev('__mockup.setShadow(false)'); ev('__mockup.setPadding(0.10)')
        export = lambda: ev('__mockup.renderToDataURL(1920, 1080)')
        ref = export()
        ink = lambda im: mask(im, lambda v: v < 235, False)
        dev0 = ink(img(ref)).getbbox()
        ev('__mockup.setCaption("Plan your week in minutes")')
        light = img(export())
        g = ink_groups(ink(light))
        pad = ev('__mockup.getState().params.padding') * 1080
        cap = box(mask(light, lambda v: v < 80, True), *g[0]) if len(g) > 1 else None
        dev = box(ink(light), g[1][0], g[-1][1]) if len(g) > 1 else None
        placed = bool(cap and dev) and cap[3] < dev[1] and dev[1] > dev0[1] and cap[1] >= pad - 2 \
            and dev[0] >= pad - 2 and dev[2] <= 1920 - pad + 2 and dev[3] <= 1080 - pad + 2
        ev('__mockup.setBackground("#1B1C1E")')
        lit = mask(img(export()), lambda v: v > 240, True)
        white = sum(lit.crop((0, cap[1], 1920, cap[3] + 1)).histogram()[255:]) if cap else 0
        ev('__mockup.setBackground("#F4F3F0")'); ev('__mockup.setCaptionTone("light")')
        lit = mask(img(export()), lambda v: v > 250, True)
        light_tone = sum(lit.crop((0, cap[1], 1920, cap[3] + 1)).histogram()[255:]) if cap else 0
        ev('__mockup.setCaptionTone("auto")'); ev('__mockup.setBackground("#FFFFFF")'); ev('__mockup.setCaption("")')
        same = export() == ref
        check('21 caption above the device', placed and white > 200 and light_tone > 200 and same and ev('__mockup.getState().caption') == '',
              (cap, dev, dev0, round(pad), white, light_tone, same))
    except Exception as e:
        check('21 caption above the device', False, str(e)[:200])
    ev('__mockup.setCaption("")'); ev("__mockup.setBackground('transparent')"); ev('__mockup.setFormat("auto", 2)'); ev('__mockup.setShadow(true, 1)')

    try:
        stone, red = (0xCF, 0xCB, 0xC4), (0xC8, 0x55, 0x3D)
        ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")'); ev('__mockup.setShadow(false)'); ev("__mockup.setBackground('transparent')")
        url = pg.evaluate(f'({FLAT})("#C8553D")')
        ev(f'__mockup.loadImageFromURL("{url}")'); ev('__mockup.setFit("fill")'); ev('__mockup.setGlare(false)')
        export = lambda: ev('__mockup.renderToDataURL(800,600)')
        ref = export()
        ev('__mockup.setStyle("clay", "#CFCBC4")')
        st = ev('__mockup.getState()')
        clay = img(export())
        px = clay.load()
        near = lambda p, c, d: max(abs(p[0] - c[0]), abs(p[1] - c[1]), abs(p[2] - c[2])) <= d
        hits = [(x, y) for y in range(0, 600, 3) for x in range(0, 800, 3) if px[x, y][3] == 255 and near(px[x, y], red, 2)]
        cx, cy = (sum(h[0] for h in hits) // len(hits), sum(h[1] for h in hits) // len(hits)) if len(hits) >= 100 else (400, 300)
        screen_ok = len(hits) >= 100 and all(px[x, y][3] == 255 and near(px[x, y], red, 2) for y in range(cy - 2, cy + 3) for x in range(cx - 2, cx + 3))
        screen = Image.new('L', clay.size, 0)
        sp = screen.load()
        for y in range(600):
            for x in range(800):
                if near(px[x, y], red, 40): sp[x, y] = 255
        sp = screen.filter(ImageFilter.MaxFilter(5)).load()
        off = []
        for y in range(600):
            for x in range(800):
                p = px[x, y]
                if p[3] != 255 or sp[x, y]: continue
                s = sum(a * b for a, b in zip(p, stone)) / sum(c * c for c in stone)
                if not 0.6 <= s <= 1.2 or not near(p, [s * c for c in stone], 4):
                    off.append(((x, y), p[:3]))
        same_box = bbox_alpha(clay) == bbox_alpha(img(ref))
        ev('__mockup.setStyle("real")')
        back = export() == ref
        check('22 clay style', (st['style'], st['clayColor']) == ('clay', '#CFCBC4') and screen_ok and not off and same_box and back,
              (screen_ok, len(off), off[:3], same_box, back))
    except Exception as e:
        check('22 clay style', False, str(e)[:200])
    ev('__mockup.clearImage()')

    try:
        look_keys = ['deviceId', 'colorId', 'style', 'clayColor', 'viewId', 'orientation', 'fit', 'glare', 'cleanBar',
                     'background', 'shadow', 'format', 'scale', 'padding', 'urlText', 'captionTone']
        ev('__mockup.setDevice("ipad")'); ev('__mockup.setStyle("clay", "#7A4FD1")'); ev('__mockup.setView("hero")')
        ev('__mockup.setOrientation("landscape")'); ev("__mockup.setBackground({ from: '#1F3A5C', to: '#E8D5B0' })")
        ev('__mockup.setShadow(true, 0.5)'); ev('__mockup.setPadding(0.2)'); ev('__mockup.setFormat("4:3", 4)')
        want = ev('__mockup.getState()')
        link = ev("location.href.split('#')[0] + '#look=' + __mockup.lookCode()")
        fresh = new_page(b)
        fresh.on('console', lambda m: errs.append('fresh: ' + m.text) if m.type == 'error' else None)
        fresh.goto(link)
        fresh.wait_for_function('window.__mockup && window.__mockup.ready', timeout=30000)
        fresh.evaluate('window.__mockup.ready')
        got = fresh.evaluate('__mockup.getState()')
        differ = [k for k in look_keys if got[k] != want[k]]
        hash_gone = fresh.evaluate('location.hash') == ''
        ev('__mockup.setOrbit(33, 21)')
        orbit_link = ev("location.href.split('#')[0] + '#look=' + __mockup.lookCode()")
        fresh.evaluate('u => { location.hash = u.split("#")[1]; }', orbit_link)
        fresh.wait_for_function('() => __mockup.getState().viewId === "free" && location.hash === ""')
        p = fresh.evaluate('__mockup.getState().params')
        orbit = abs(p['az'] - 33) < 0.1 and abs(p['el'] - 21) < 0.1
        fresh.context.close()
        before = ev('__mockup.getState()'); before.pop('frameCount')
        n_errs = len(errs)
        rejected = [ev('__mockup.applyLook("v1.garbage")'), ev('__mockup.applyLook("nonsense")')]
        after = ev('__mockup.getState()'); after.pop('frameCount')
        check('23 shareable look link', not differ and hash_gone and orbit and rejected == [False, False] and before == after and len(errs) == n_errs,
              (differ, hash_gone, (round(p['az'], 2), round(p['el'], 2)), rejected, before == after, errs[n_errs:]))
    except Exception as e:
        check('23 shareable look link', False, str(e)[:200])
    ev('__mockup.setStyle("real")'); ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")'); ev('__mockup.setFormat("auto", 2)')
    ev('__mockup.setPadding(0.10)'); ev('__mockup.setShadow(true, 1)'); ev("__mockup.setBackground({ gradient: 'mist' })"); ev("__mockup.setBackground('transparent')")

    try:
        ev('__mockup.clearImage()'); ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")')
        files = []
        for i in range(2):
            buf = io.BytesIO(); Image.new('RGB', (1206, 2622), '#D8DCE0').save(buf, 'PNG')
            files.append({'name': f'store {i}.png', 'mimeType': 'image/png', 'buffer': buf.getvalue()})
        pg.set_input_files('#fileInput', files)
        pg.wait_for_function('() => { const s = __mockup.getState(); return s.shots.length === 2 && s.image && s.image.name === "store 0.png"; }')
        ev('__mockup.setCaption("Plan your week")')
        pg.click('#shots .shot:nth-child(2)')
        pg.wait_for_function('() => __mockup.getState().image.name === "store 1.png"')
        ev('__mockup.setCaption("Share with friends")')
        pg.click('#shots .shot:nth-child(1)')
        pg.wait_for_function('() => __mockup.getState().image.name === "store 0.png"')
        ev('__mockup.setFormat("store-set", 1)'); ev('__mockup.setBackground("#FFFFFF")')
        all_hidden = ev('document.getElementById("downloadAllBtn").hidden')
        label = ev('document.querySelector("#downloadBtn .lbl").textContent')
        with pg.expect_download(timeout=240000) as dl:
            pg.click('#downloadBtn')
        pg.wait_for_function('() => !document.getElementById("downloadBtn").disabled', timeout=240000)
        z = zipfile.ZipFile(dl.value.path())
        names = z.namelist()
        folders = {}
        for n in names:
            folder, _, base = n.partition('/')
            folders.setdefault(folder, []).append(base)
        bad = [] if z.testzip() is None and all(not n.startswith('/') and '\\' not in n for n in names) else ['zip']
        for folder, bases in folders.items():
            w, h = map(int, folder.rsplit('-', 1)[1].split('x'))
            shots_ = [Image.open(io.BytesIO(z.read(f'{folder}/{n}'))) for n in sorted(bases)]
            if sorted(bases) != ['01-store 0.png', '02-store 1.png'] or any(s.mode != 'RGB' or s.size != (w, h) for s in shots_):
                bad.append((folder, bases, [(s.mode, s.size) for s in shots_])); continue
            diff = ImageChops.difference(shots_[0], shots_[1]).getbbox()
            band = (0, 0, w, diff[3] + 1) if diff else None
            dark = [sum(mask(s.crop(band), lambda v: v < 80, True).histogram()[255:]) if band else 0 for s in shots_]
            if not diff or diff[3] > 0.3 * h or min(dark) < 100:
                bad.append((folder, diff, dark))
        st = ev('__mockup.getState()')
        ev('__mockup.setDevice("browser")')
        disabled = ev('document.querySelector("#format option[value=store-set]").disabled')
        fallback = ev('__mockup.getState().format')
        check('24 store set exports every size', not bad and sorted(folders) == ['iphone-6.3in-1206x2622', 'iphone-6.5in-1284x2778', 'iphone-6.9in-1320x2868']
              and all_hidden and label == 'Download store set' and st['format'] == 'store-set' and st['image']['name'] == 'store 0.png'
              and disabled and fallback == 'auto', (dl.value.suggested_filename, names, bad, all_hidden, label, st['format'], st['image'], disabled, fallback))
    except Exception as e:
        check('24 store set exports every size', False, str(e)[:200])
    try:
        ev('__mockup.clearImage()'); ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("tilt-right")')
        colours = ['#C02020', '#20A040', '#2040C0']
        files = []
        for i, colour in enumerate(colours):
            buf = io.BytesIO(); Image.new('RGB', (1206, 2622), colour).save(buf, 'PNG')
            files.append({'name': f'pano {i}.png', 'mimeType': 'image/png', 'buffer': buf.getvalue()})
        pg.set_input_files('#fileInput', files)
        pg.wait_for_function('() => { const s = __mockup.getState(); return s.shots.length === 3 && !s.busy; }')
        ev('__mockup.setFormat("appstore-iphone", 1)'); ev('__mockup.setBackground({ from: "#101010", to: "#F0F0F0" })')
        off_row = ev('document.getElementById("panoramaRow").hidden')
        ev('__mockup.setPanorama(true)')
        pg.click('#shots .shot:nth-child(2)')
        pg.wait_for_function('() => __mockup.getState().image.name === "pano 1.png"')
        label = ev('document.querySelector("#downloadBtn .lbl").textContent')
        all_hidden = ev('document.getElementById("downloadAllBtn").hidden')
        active = ev('__mockup.getState().panoramaActive')
        painted = '''(id) => { const c = document.getElementById(id); if (c.width < 2) return false;
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          for (let i = 3; i < d.length; i += 4 * 97) if (d[i] > 200) return true; return false; }'''
        pg.wait_for_function(f'() => ({painted})("under") && ({painted})("over")', timeout=60000)
        rendered = ev('__mockup.renderFiles()')
        pg.wait_for_timeout(600)
        box = ev('(() => { const r = document.getElementById("frameOutline").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()')
        shown = Image.open(io.BytesIO(pg.screenshot())).convert('RGB').getpixel((int(box[0]), int(box[1])))
        restored = all(abs(c - int(colours[1][i:i + 2], 16)) <= 12 for c, i in zip(shown, (1, 3, 5)))
        frames = [Image.open(io.BytesIO(base64.b64decode(f['data']))) for f in rendered]
        names = [f['name'] for f in rendered]
        shape = names == ['01-pano 0.png', '02-pano 1.png', '03-pano 2.png'] and all(f.mode == 'RGB' and f.size == (1320, 2868) for f in frames)
        w, h = frames[0].size
        from PIL import ImageStat
        seams = []
        for left, right in zip(frames, frames[1:]):
            diff = ImageChops.difference(left.crop((w - 1, 0, w, h)), right.crop((0, 0, 1, h)))
            seams.append(max(ImageStat.Stat(diff).mean))
        near = lambda px, colour: all(abs(c - int(colour[i:i + 2], 16)) <= 2 for c, i in zip(px, (1, 3, 5)))
        middle = [frames[1].getpixel((int(x * w), h // 2)) for x in (0.04, 0.5, 0.93)]
        fan = all(near(px, colour) for px, colour in zip(middle, colours))
        ramp = [sum(f.getpixel((w // 2, 4))) for f in frames]
        code = ev('__mockup.lookCode()')
        ev('__mockup.setPanorama(false)')
        off = (ev('__mockup.getState().panoramaActive'), ev('document.querySelector("#downloadBtn .lbl").textContent'), ev(f'({painted})("over")'))
        ev(f'__mockup.applyLook("{code}")')
        back = ev('__mockup.getState().panorama')
        ev('__mockup.setOrientation("landscape")')
        landscape = ev('__mockup.getState()')
        ev('__mockup.setOrientation("portrait")'); ev('__mockup.setPanorama(false)')
        check('25 panorama joins a set into one strip', shape and max(seams) < 3 and fan and restored and ramp[0] < ramp[1] < ramp[2] and not off_row and active
              and label == 'Download panorama' and all_hidden and off == (False, 'Download PNG', False) and back is True
              and landscape['panorama'] is True and landscape['panoramaActive'] is False,
              (names, [(f.mode, f.size) for f in frames], [round(v, 2) for v in seams], middle, shown, ramp, off_row, active, label, all_hidden, off, back))
    except Exception as e:
        check('25 panorama joins a set into one strip', False, str(e)[:200])
    ev('__mockup.clearImage()'); ev('__mockup.setDevice("iphone")'); ev('__mockup.setView("front")'); ev('__mockup.setFormat("auto", 2)')
    ev("__mockup.setBackground('transparent')"); ev('__mockup.setShadow(true, 1)')
    print('errors:', errs[:5])
    b.close()

passed = sum(1 for _, ok in results if ok)
print(f"{passed}/{len(results)} passed")
sys.exit(0 if results and passed == len(results) else 1)
