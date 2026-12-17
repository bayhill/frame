import sys
from PIL import Image
files = sys.argv[2:]; out = sys.argv[1]
ims = [Image.open(f).convert('RGB') for f in files]
w, h = ims[0].size
cols = min(4, len(ims)); rows = (len(ims)+cols-1)//cols
s = Image.new('RGB', (w*cols, h*rows), (200,200,200))
for i, im in enumerate(ims): s.paste(im, ((i%cols)*w, (i//cols)*h))
s.save(out)
