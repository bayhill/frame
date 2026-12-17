import sys
from PIL import Image
L=lambda p: round(0.2126*p[0]+0.7152*p[1]+0.0722*p[2])
for fn in sys.argv[1:]:
  im=Image.open(fn).convert('RGBA'); W,H=im.size; px=im.load()
  bb=im.getchannel('A').getbbox(); out=[]
  for f in (0.15,0.3,0.5,0.7,0.85):
    y=int(bb[1]+(bb[3]-bb[1])*f); x=W-1
    while px[x,y][3]<200: x-=1
    out.append(max(L(px[x-i,y]) for i in range(0,3)))
  print(fn.split('/')[-1], 'right-edge peak luma', out)
