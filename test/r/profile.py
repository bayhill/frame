"""Band luma profile along the device length (tilt-left, left band) and bevel peak per row."""
import sys
from PIL import Image
def luma(p): return 0.2126*p[0] + 0.7152*p[1] + 0.0722*p[2]
fn = sys.argv[1]
im = Image.open(fn).convert('RGBA'); W, H = im.size; px = im.load()
bb = im.getchannel('A').point(lambda v: 255 if v > 128 else 0).getbbox()
top, bot = bb[1], bb[3]
out = []
for f in [0.1,0.2,0.3,0.4,0.5,0.6,0.7,0.8,0.9]:
    y = int(top + (bot-top)*f)
    x = 0
    while x < W and px[x, y][3] < 255: x += 1
    row = []
    x0 = x
    while x < W and len(row) < 40:
        row.append(round(luma(px[x, y]))); x += 1
    out.append(f'{f:.1f}: ' + ' '.join('%3d' % v for v in row[:26]))
print('\n'.join(out))
