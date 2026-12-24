import cv2,numpy as np,ctypes,os,subprocess
H=os.path.dirname(os.path.abspath(__file__));SO=os.path.join(os.environ.get('HANDDRAWN_CACHE','/tmp/handdrawn'),'paint.so');os.makedirs(os.path.dirname(SO),exist_ok=True)
if not os.path.exists(SO): subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-shared','-fPIC',H+'/paint.c','-o',SO,'-lm'])
MODEL=os.path.join(os.path.dirname(SO),'isnet-general-use.onnx');MODEL_URL='https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx'
# 風格＝一組參數。要新風格就在這裡加一列，流程不用改
STYLES={
 'watercolor':dict(R=7,line=1.25,ink=1.05,light=.05,sat=1.2,contrast=.66),   # 目前 App 用的
 'ink-wash':dict(R=8,line=1.5,ink=1.25,light=.2,sat=.55,contrast=.5),        # 淡彩鋼筆
 'soft':dict(R=10,line=1.1,ink=.5,light=.16,sat=1.05,contrast=.5),           # 柔和、幾乎沒有線
 'drawn':dict(R=6,line=1.5,ink=1.05,light=.16,sat=1.,contrast=.9),           # 原創向量圖上色用
 'background':dict(R=8,line=1.4,ink=.85,light=.12,sat=1.1,contrast=.6)}
L=ctypes.CDLL(SO);F=np.ctypeslib.ndpointer(np.float32,flags='C');I=ctypes.c_int;D=ctypes.c_float
L.kuwa.argtypes=[F]*5+[I,I,I,D];L.fdog.argtypes=[F]*4+[I,I,D,D,D]
_s=None
def matte(bgr):
    global _s
    if _s is None:
        import onnxruntime as ort
        if not os.path.exists(MODEL): subprocess.check_call(['curl','-fsSL','-o',MODEL,MODEL_URL])
        _s=ort.InferenceSession(MODEL,providers=['CPUExecutionProvider'])
    h,w=bgr.shape[:2];x=cv2.resize(bgr,(1024,1024),interpolation=cv2.INTER_AREA)[:,:,::-1].astype(np.float32)/255-.5
    o=_s.run(None,{_s.get_inputs()[0].name:x.transpose(2,0,1)[None].copy()})[0][0,0];o=(o-o.min())/(np.ptp(o)+1e-6)
    return cv2.resize(o,(w,h),interpolation=cv2.INTER_LINEAR)
def noise(h,w,s,seed):
    r=np.random.default_rng(seed);n=np.zeros((h,w),np.float32);a=1
    for k in(s,s/2,s/4): n+=a*cv2.resize(r.standard_normal((int(h/k)+3,int(w/k)+3)).astype(np.float32),(w,h),interpolation=cv2.INTER_CUBIC);a*=.6
    return n/n.std()
def flow(g,s):
    gx=cv2.Sobel(g,cv2.CV_32F,1,0);gy=cv2.Sobel(g,cv2.CV_32F,0,1);b=lambda v:cv2.GaussianBlur(v,(0,0),s)
    E,Q,G=b(gx*gx),b(gx*gy),b(gy*gy);t=.5*np.arctan2(2*Q,E-G)+np.pi/2;r=np.sqrt((E-G)**2+4*Q*Q)
    return np.cos(t).astype(np.float32).copy(),np.sin(t).astype(np.float32).copy(),(r/(E+G+1e-6)).astype(np.float32)
def paint(bgr,mask=None,R=6,ink=1.0,light=0.,sat=1.25,seed=1,line=1.1,contrast=.8):
    """照片→手繪水彩。bgr uint8；mask 0..1；回傳 bgr float 0..1（白紙上）和 alpha"""
    h,w=bgr.shape[:2];im=cv2.bilateralFilter(bgr,7,30,5)
    lab=cv2.cvtColor(im.astype(np.float32)/255,cv2.COLOR_BGR2LAB);l=lab[...,0]
    sel=l[mask>.6] if mask is not None and (mask>.6).sum()>500 else l.ravel()
    lo,hi=np.percentile(sel,[2,98]);l=np.clip((l-lo)/(hi-lo+1e-3),0,1);l=l*(.55+.45*contrast)+(1-(.55+.45*contrast))*.62
    m=float(np.median(l[mask>.6] if mask is not None else l));g=np.clip(np.log(.60+light)/np.log(np.clip(m,.08,.95)),.42,1.25);l=l**g
    lab[...,0]=18+l*80;c=np.hypot(lab[...,1],lab[...,2]);k=sat*(1+.35*np.exp(-((c-22)/14)**2));lab[...,1]*=k;lab[...,2]*=k;lab[...,2]+=2.5
    im=np.clip(cv2.cvtColor(lab,cv2.COLOR_LAB2BGR),0,1).astype(np.float32).copy()
    gl=cv2.cvtColor(im,cv2.COLOR_BGR2GRAY);tx,ty,A=flow(gl,3.)
    k=np.empty_like(im);L.kuwa(im,tx,ty,A,k,w,h,R,7.)
    # 分層上色：亮度收成幾層，邊界柔化
    q=cv2.cvtColor(k,cv2.COLOR_BGR2LAB);n=7;v=q[...,0]/100*n;f=np.floor(v);q[...,0]=(f+.5+np.tanh((v-f-.5)*4)/np.tanh(2)*.5)*100/n*.65+q[...,0]*.35
    col=np.clip(cv2.cvtColor(q,cv2.COLOR_LAB2BGR),0,1)
    # 顏料邊緣沉積＋顆粒＋水痕
    s1=cv2.GaussianBlur(col,(0,0),2.2);edge=np.clip(cv2.cvtColor((s1-col).astype(np.float32),cv2.COLOR_BGR2GRAY),0,1)
    dens=1+.9*edge*3+.07*noise(h,w,70,seed)+.035*noise(h,w,5,seed+1)
    col=1-(1-col)*np.clip(dens,.55,1.6)[...,None]
    # 墨線：線條順著輪廓走，粗細深淺有變化
    g2=cv2.GaussianBlur(gl,(0,0),.6).astype(np.float32).copy();d=np.empty_like(g2);L.fdog(g2,tx,ty,d,w,h,line,4.,.985)
    base=g2*.015;e=np.clip(-(d-base)*42*(1+.25*noise(h,w,40,seed+2))-.12,0,1);e=cv2.GaussianBlur(e,(0,0),.5)*ink
    inkc=np.array([.17,.20,.27],np.float32)
    al=None
    if mask is not None:
        al=np.clip((mask-.35)/.3,0,1).astype(np.float32)
        rim=np.clip(1-np.abs(cv2.GaussianBlur(al,(0,0),1.6)-.42)*3.4,0,1)*np.clip(.8+.25*noise(h,w,30,seed+3),.25,1);e=np.maximum(e,rim*.85*min(ink,1))
        al=np.clip(cv2.GaussianBlur(al,(0,0),1.2)*1.5,0,1)
    col=col*(1-e[...,None]*.88)+inkc*e[...,None]*.88
    return np.clip(col,0,1),al
def crop(path,b=(0,0,1,1),size=900):
    from PIL import Image,ImageOps
    im=cv2.cvtColor(np.asarray(ImageOps.exif_transpose(Image.open(path)).convert('RGB')),cv2.COLOR_RGB2BGR);h,w=im.shape[:2];x0,y0,x1,y1=b;im=im[int(y0*h):int(y1*h),int(x0*w):int(x1*w)];r=size/max(im.shape[:2])
    return cv2.resize(im,None,fx=r,fy=r,interpolation=cv2.INTER_AREA if r<1 else cv2.INTER_CUBIC)
