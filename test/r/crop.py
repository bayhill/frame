import sys
from PIL import Image
# crop.py in out x0 y0 x1 y1 [scale] [bg]
a = sys.argv
im = Image.open(a[1]).convert('RGBA')
bg = Image.new('RGBA', im.size, tuple(int(a[8][i:i+2],16) for i in (0,2,4)) + (255,) if len(a) > 8 else (200,200,200,255)); bg.alpha_composite(im)
x0,y0,x1,y1 = map(int, a[3:7]); s = float(a[7]) if len(a) > 7 else 1
c = bg.crop((x0,y0,x1,y1)).convert('RGB')
c = c.resize((int((x1-x0)*s), int((y1-y0)*s)), Image.LANCZOS)
c.save(a[2])
