import cairosvg,glob,os
from draw import *
for f in sorted(glob.glob('/home/claude/travel-hub/tools/handdrawn/scenes/*.svg')):
    k=os.path.basename(f)[:-4];b=cairosvg.svg2png(url=f,output_width=1200);im=cv2.imdecode(np.frombuffer(b,np.uint8),1)
    a,_=paint(im,None,R=6,ink=.8,light=.14,sat=1.0,seed=len(k)*7,line=1.3,contrast=.75);a=(a*255).astype(np.uint8);r=960/max(a.shape[:2]);cv2.imwrite(f'day/scene-{k}.png',cv2.resize(a,None,fx=r,fy=r,interpolation=cv2.INTER_AREA))
