"""Measure the visible left side band of a tilt-left slab render (transparent bg, shadow off)."""
import sys
from PIL import Image
def luma(p): return 0.2126*p[0] + 0.7152*p[1] + 0.0722*p[2]
def band(fn, y0f=0.55, y1f=0.85):
    im = Image.open(fn).convert('RGBA'); W, H = im.size; px = im.load()
    al = im.getchannel('A').point(lambda v: 255 if v > 128 else 0); bb = al.getbbox()
    top, bot = bb[1], bb[3]
    vals, cols, widths = [], [], []
    for y in range(int(top + (bot-top)*y0f), int(top + (bot-top)*y1f), 3):
        x = 0
        while x < W and px[x, y][3] < 255: x += 1
        x += 1
        row = []
        while x < W and luma(px[x, y]) > 28 and len(row) < 60:
            row.append(px[x, y]); x += 1
        if len(row) >= 3:
            vals += [luma(p) for p in row]; cols += row; widths.append(len(row))
    n = len(cols)
    avg = tuple(sum(c[i] for c in cols)/n for i in range(3))
    return sum(vals)/len(vals), avg, sum(widths)/len(widths), min(vals), max(vals)
if __name__ == '__main__':
    sw = {'natural':'B5AFA6','white':'E3E1DB','desert':'C4A48C','black-titanium':'3A3A3C','silver':'D5D6D8','space-black':'2E2E30','graphite':'3A3B3E','sage':'A9B3A4'}
    for fn in sys.argv[1:]:
        L, avg, w, mn, mx = band(fn)
        key = next((k for k in sw if k in fn.split('/')[-1]), None)
        s = sw.get(key)
        sl = luma(tuple(int(s[i:i+2],16) for i in (0,2,4))) if s else 0
        print(f'{fn.split("/")[-1]:50s} band luma {L:6.1f} (min {mn:5.1f} max {mx:5.1f}) swatch {sl:6.1f} ratio {L/sl if sl else 0:5.2f} avg #{"".join("%02X"%round(c) for c in avg)} width {w:.1f}')
