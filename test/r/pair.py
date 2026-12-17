import sys
from PIL import Image
# pair.py out scale img1 img2 ... (composited on own bg already for non-transparent)
out, s = sys.argv[1], float(sys.argv[2]); ims = []
for f in sys.argv[3:]:
    im = Image.open(f).convert('RGBA'); bg = Image.new('RGBA', im.size, (200,200,200,255)); bg.alpha_composite(im)
    im = bg.convert('RGB'); ims.append(im.resize((int(im.width*s), int(im.height*s)), Image.LANCZOS))
W = sum(i.width for i in ims); H = max(i.height for i in ims)
sh = Image.new('RGB', (W, H)); x = 0
for i in ims: sh.paste(i, (x, 0)); x += i.width
sh.save(out)
