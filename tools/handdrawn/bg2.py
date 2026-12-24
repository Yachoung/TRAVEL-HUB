from draw import *
B={'seoul-palace':(100,(.1,.2,1,.875),'首爾宮殿'),'maple-pavilion':(183,(0,0,1,1),'楓湖亭子'),'asakusa':(207,(0,.1,.92,.8),'淺草寺塔'),'hoi-an':(552,(.02,.12,.86,.92),'會安橋'),'old-town-clock':(318,(0,0,.8,.68),'老街鐘樓')}
def one(k):
    n,(x0,y0,x1,y1),_=B[k];im=cv2.imread(f'src2/{n}.jpg');h,w=im.shape[:2];im=im[int(y0*h):int(y1*h),int(x0*w):int(x1*w)];r=1300/max(im.shape[:2]);im=cv2.resize(im,None,fx=r,fy=r,interpolation=cv2.INTER_AREA)
    c,_a=paint(im,None,R=8,ink=.85,light=.12,sat=1.1,seed=n+3,line=1.4,contrast=.6);cv2.imwrite(f'full/{k}.png',(c*255).astype(np.uint8))
if __name__=='__main__':
    for k in B: one(k)
