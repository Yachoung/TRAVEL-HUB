#!/usr/bin/env python3
"""照片 → 單一手繪素材（去背、透明底）。用法：
  python3 make.py recipes.json out/ [--style watercolor] [--only id1,id2]
  python3 make.py --grid recipes.json grid.png     # 畫 10x10 格線，用來抓座標
recipes.json＝[{"id","zh","category","photo","crop":[x0,y0,x1,y1],"ops":{...}}]，座標都是 0~1。
category 是 background 就整張畫、不去背。ops（都可省略）：
  add 補回多邊形　el 補回橢圓[cx,cy,rx,ry]（盤子、碗）　cut/hole 去掉多邊形
  only 不用自動去背，只留這些多邊形　gc 給大概範圍，讓程式找邊（單一食物）　red [y] 只留紅色（鳥居、朱紅建築）
  inp 抹掉商標、店名、車牌 [x0,y0,x1,y1]　fade [y0,y1] 底部淡出（建築被截斷時）　light 再提亮
"""
import json,sys,os,argparse
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from draw import *
def poly(m,p,v):
    h,w=m.shape;cv2.fillPoly(m,[np.array([[int(x*w),int(y*h)] for x,y in p])],v,16)
def R(x0,y0,x1,y1): return [(x0,y0),(x1,y0),(x1,y1),(x0,y1)]
def one(a,style='watercolor'):
    o=a.get('ops',{})
    if a['category']=='background':
        c,_=paint(crop(a['photo'],a.get('crop',(0,0,1,1)),1300),None,seed=len(a['id']),**STYLES['background' if style=='watercolor' else style]);return (c*255).astype(np.uint8)
    im=crop(a['photo'],a.get('crop',(0,0,1,1)));h,w=im.shape[:2]
    if 'inp' in o:
        q=np.zeros((h,w),np.uint8)
        for r in o['inp']: poly(q,R(*r),255)
        im=cv2.inpaint(im,q,5,cv2.INPAINT_TELEA)
    m=np.zeros((h,w),np.float32) if 'only' in o or 'gc' in o else matte(im)
    m=m.copy()
    for p in o.get('only',[])+o.get('add',[]): poly(m,p,1.)
    for x,y,a,c in o.get('el',[]): cv2.ellipse(m,(int(x*w),int(y*h)),(int(a*w),int(c*h)),0,0,360,1.,-1,16)
    for p in o.get('cut',[])+o.get('hole',[]): poly(m,p,0.)
    for p in o.get('gc',[]):
        t=np.zeros((h,w),np.float32);poly(t,p,1.);t8=(t>.5).astype(np.uint8);er=cv2.erode(t8,np.ones((3,3),np.uint8),iterations=int(w*.025));di=cv2.dilate(t8,np.ones((3,3),np.uint8),iterations=int(w*.02))
        gm=np.where(er>0,cv2.GC_PR_FGD,np.where(di>0,cv2.GC_PR_BGD,cv2.GC_BGD)).astype(np.uint8);gm[cv2.erode(er,np.ones((3,3),np.uint8),iterations=int(w*.05))>0]=cv2.GC_FGD
        cv2.grabCut(im,gm,None,np.zeros((1,65)),np.zeros((1,65)),6,cv2.GC_INIT_WITH_MASK);t=((gm&1)>0).astype(np.uint8);t=cv2.morphologyEx(cv2.morphologyEx(t,cv2.MORPH_CLOSE,np.ones((25,25),np.uint8)),cv2.MORPH_OPEN,np.ones((25,25),np.uint8));m=cv2.GaussianBlur(t.astype(np.float32),(0,0),4);m=np.clip((m-.5)*3+.5,0,1)
    if 'red' in o:
        A=cv2.GaussianBlur(cv2.cvtColor(im,cv2.COLOR_BGR2LAB),(0,0),2)[...,1].astype(np.float32)-128;t=(A>14).astype(np.uint8);t=cv2.morphologyEx(t,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8));t[:int(o['red']*h)]=1;m*=t
    # 只留大塊
    bn=(m>.45).astype(np.uint8);nn,lb,st,_=cv2.connectedComponentsWithStats(bn);keep=st[1:,4].max()*.03 if nn>1 else 0
    for i in range(1,nn):
        if st[i,4]<keep: m[lb==i]=0
    m=cv2.GaussianBlur(m,(0,0),1.)
    s=sum(map(ord,a['id']));st=dict(STYLES[style]);st['light']+=o.get('light',0);c,al=paint(im,m,seed=s,**st)
    if 'fade' in o:
        y0,y1=o['fade'];yy=np.linspace(0,1,h,dtype=np.float32)[:,None]+.022*noise(h,w,60,s+9)+.006*noise(h,w,8,s+8);f=np.clip((y1-yy)/(y1-y0),0,1);al=al*f**.8;c=c+(1-c)*(1-f)[...,None]*.5
    return finish(c,al)
def finish(c,al,size=640):
    ys,xs=np.where(al>.08);y0,y1,x0,x1=max(ys.min()-4,0),ys.max()+4,max(xs.min()-4,0),xs.max()+4;o=np.dstack([c*al[...,None],al])[y0:y1,x0:x1].astype(np.float32);r=min(1,size/max(o.shape[:2]))
    o=cv2.resize(o,None,fx=r,fy=r,interpolation=cv2.INTER_AREA);o[...,:3]/=np.maximum(o[...,3:],1e-3);return (np.clip(o,0,1)*255).astype(np.uint8)
def sheet(O,f,T=300,C=6):
    S=np.zeros((((len(O)-1)//C+1)*T,C*T,3),np.uint8);S[:]=(236,243,246)
    for j,(k,o) in enumerate(O):
        r=(T-26)/max(o.shape[:2]);q=cv2.resize(o,None,fx=r,fy=r,interpolation=3).astype(np.float32);y,x=j//C*T+2,j%C*T+(T-q.shape[1])//2;a=q[...,3:]/255 if q.shape[2]==4 else 1;t=S[y:y+q.shape[0],x:x+q.shape[1]];t[:]=q[...,:3]*a+t*(1-a);cv2.putText(S,k,(j%C*T+4,j//C*T+T-8),0,.55,(0,0,200),1,16)
    cv2.imwrite(f,S)
if __name__=='__main__':
    A=argparse.ArgumentParser();A.add_argument('recipes');A.add_argument('out');A.add_argument('--style',default='watercolor',choices=list(STYLES));A.add_argument('--only');A.add_argument('--grid',action='store_true');z=A.parse_args()
    L_=[a for a in json.load(open(z.recipes)) if not z.only or a['id'] in z.only.split(',')]
    if z.grid:
        O=[]
        for a in L_:
            im=crop(a['photo'],a.get('crop',(0,0,1,1)),440);h,w=im.shape[:2]
            for i in range(1,10): k=(0,0,255) if i==5 else (255,255,0);cv2.line(im,(w*i//10,0),(w*i//10,h),k,1);cv2.line(im,(0,h*i//10),(w,h*i//10),k,1)
            O.append((a['id'],im))
        sheet(O,z.out,470,4);sys.exit()
    os.makedirs(z.out,exist_ok=True);O=[]
    from PIL import Image
    for a in L_:
        o=one(a,z.style);O.append((a['id'],o));i=Image.fromarray(cv2.cvtColor(o,cv2.COLOR_BGRA2RGBA if o.shape[2]==4 else cv2.COLOR_BGR2RGB));n=1080 if a['category']=='background' else 440;i.thumbnail((n,n),Image.LANCZOS);i.save(f"{z.out}/{a['id']}.webp",quality=80,method=6)
    sheet(O,z.out+'/_總表.png');print('完成',len(O),'張，先看 _總表.png')
