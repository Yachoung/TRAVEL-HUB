import json,urllib.request,os,sys
from draw import *
# 編號: (cand3 編號, 裁切 x0,y0,x1,y1)
F=(0,0,1,1)
B={'tyo-1':(9,F),'tyo-2':(65,F),'tyo-3':(76,F),'tyo-4':(84,F),'tyo-5':(130,F),
'sel-2':(152,F),'sel-3':(161,F),'sel-6':(266,(0,0,1,.8)),'sel-7':(277,F),
'vn-1':(279,F),'vn-2':('vn:2025-03-28:17',(0,0,1,.6)),'vn-3':(310,F),'vn-4':(325,(0,0,.88,1)),'vn-5':(375,F),'vn-7':(411,F),'vn-8':(416,F),
'eu-2':(433,(0,0,1,.88)),'eu-3':(458,F),'eu-5':(554,F),'eu-6':(569,F),'eu-8':(648,(0,0,1,.88)),'eu-9':(696,F),'eu-10':(720,F),'eu-11':(756,F),'eu-12':(809,(0,0,1,.85)),'eu-13':(829,F),'eu-14':(878,F),
'kix-1':(890,F),'kix-2':(930,(0,0,1,.85)),'kix-3':(958,F),'kix-4':(993,F),'kix-5':(1055,F),'kix-7':(1106,F),'kix-8':(1133,F),'kix-9':(1134,F)}
c=json.load(open('cand3.json'))
def pid(n):
    if isinstance(n,int):return c[n]['id']
    k,d,j=n.split(':');ids=json.load(open(f'ids_{k}.json'))['ids'];m=json.load(open(f'm_{k}.json'))
    return ids[sorted([p for p in m['items'] if p['kind']=='photo' and p['day']==d and p['file'] in ids],key=lambda p:p['t'])[int(j)]['file']]
def one(k):
    n,(x0,y0,x1,y1)=B[k];f=f'src3/{k}.jpg'
    if not os.path.exists(f):open(f,'wb').write(urllib.request.urlopen(f"https://lh3.googleusercontent.com/d/{pid(n)}=w1600",timeout=60).read())
    im=cv2.imread(f);h,w=im.shape[:2];im=im[int(y0*h):int(y1*h),int(x0*w):int(x1*w)];r=1200/max(im.shape[:2]);im=cv2.resize(im,None,fx=r,fy=r,interpolation=cv2.INTER_AREA)
    a,_=paint(im,None,R=8,ink=.85,light=.14,sat=1.1,seed=len(k)*13+ord(k[-1]),line=1.4,contrast=.6);a=(a*255).astype(np.uint8);r=840/max(a.shape[:2]);cv2.imwrite(f'day/{k}.png',cv2.resize(a,None,fx=r,fy=r,interpolation=cv2.INTER_AREA))
for k in sys.argv[1:] or B:one(k)
