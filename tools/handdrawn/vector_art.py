"""照片裡沒有的東西：原創向量圖，再用同一種筆觸上色。要新的就加一個函式和 V 一列。
用法：python3 vector_art.py out/ [plane torii …]"""
import cairocffi as C,numpy as np,cv2,os,sys,math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from draw import *
from make import finish
W=900
def surf(fn):
    s=C.ImageSurface(C.FORMAT_ARGB32,W,W);c=C.Context(s);fn(c);a=np.frombuffer(s.get_data(),np.uint8).reshape(W,W,4).copy();return a
def col(c,h,a=1): c.set_source_rgba(*[int(h[i:i+2],16)/255 for i in(1,3,5)],a)
def P(c,d,f,st=None):
    t=d.replace(',',' ').split();i=0;c.new_path()
    while i<len(t):
        k=t[i];i+=1
        if k=='Z':c.close_path();continue
        n={'M':2,'L':2,'C':6}[k];v=list(map(float,t[i:i+n]));i+=n;{'M':c.move_to,'L':c.line_to,'C':c.curve_to}[k](*v)
    col(c,f);c.fill_preserve()
    if st: col(c,st);c.set_line_width(5);c.stroke()
    c.new_path()
def RR(c,x,y,w,h,r,f,st=None):
    c.new_path();c.arc(x+w-r,y+r,r,-math.pi/2,0);c.arc(x+w-r,y+h-r,r,0,math.pi/2);c.arc(x+r,y+h-r,r,math.pi/2,math.pi);c.arc(x+r,y+r,r,math.pi,1.5*math.pi);c.close_path();col(c,f);c.fill_preserve()
    if st: col(c,st);c.set_line_width(5);c.stroke()
    c.new_path()
def O(c,x,y,r,f,ry=None):
    c.save();c.translate(x,y);c.scale(1,(ry or r)/r);c.arc(0,0,r,0,7);c.restore();col(c,f);c.fill()
def G(c,x0,y0,x1,y1,*st):
    g=C.LinearGradient(x0,y0,x1,y1)
    for o,h in st:g.add_color_stop_rgba(o,*[int(h[i:i+2],16)/255 for i in(1,3,5)],1)
    c.set_source(g)
def plane(c):
    P(c,'M 470 430 L 640 170 L 700 165 L 610 440 Z','#9fb4c6','#51636f')
    P(c,'M 90 505 C 60 455 130 415 230 405 L 700 385 L 790 250 L 850 245 L 822 400 C 860 425 850 470 800 480 L 420 565 C 250 600 120 575 90 505 Z','#f1f0ea','#51636f')
    P(c,'M 95 515 C 130 575 260 595 420 562 L 800 478 C 830 472 845 455 842 440 L 400 520 C 260 540 150 535 95 515 Z','#d2dae0')
    P(c,'M 735 332 L 790 250 L 850 245 L 826 378 L 760 384 Z','#d9774e','#51636f')
    P(c,'M 395 490 L 610 470 L 420 745 L 350 755 Z','#b9c8d4','#51636f');RR(c,395,610,110,46,22,'#d9774e','#51636f')
    P(c,'M 118 462 L 168 428 L 215 424 L 200 456 Z','#4c6478')
    for i in range(10): RR(c,255+i*43,434-i*3.2,20,26,8,'#4c6478')
def shinkansen(c):
    P(c,'M 40 640 C 60 560 170 470 330 425 C 420 400 520 395 860 392 L 860 668 L 130 668 C 80 668 45 660 40 640 Z','#f3f2ed','#4c5b66')
    P(c,'M 40 640 C 60 590 120 540 190 505 C 300 560 560 570 860 565 L 860 612 L 60 628 Z','#4f86a8')
    P(c,'M 60 628 L 860 612 L 860 668 L 130 668 C 80 668 45 660 40 640 Z','#d8dcdb')
    P(c,'M 262 456 C 310 432 360 422 408 420 L 398 478 L 268 492 Z','#3c4c58','#2c3942')
    RR(c,455,440,62,165,12,'#e6e6df','#7c8890')
    for i in range(4): RR(c,555+i*78,448,48,58,12,'#3c4c58')
    P(c,'M 90 610 L 160 578 L 168 596 L 98 624 Z','#fbe7a6','#4c5b66')
    RR(c,30,690,840,14,6,'#8b8378');[RR(c,60+i*92,704,40,20,4,'#a39a8c') for i in range(9)]
def cruise(c):
    P(c,'M 60 560 L 850 520 C 840 610 800 690 760 710 L 190 710 C 120 690 80 630 60 560 Z','#3f5f7c','#33424e')
    P(c,'M 60 560 L 850 520 L 846 548 L 68 588 Z','#f4f1ea');P(c,'M 158 690 L 782 690 L 760 716 L 190 716 Z','#c2583f')
    P(c,'M 150 552 L 170 470 L 740 445 L 780 522 Z','#f7f5ef','#5d6a72');P(c,'M 215 468 L 235 390 L 670 372 L 700 447 Z','#f7f5ef','#5d6a72');P(c,'M 290 388 L 305 325 L 560 315 L 580 376 Z','#f7f5ef','#5d6a72')
    P(c,'M 410 320 L 420 215 L 505 210 L 510 316 Z','#d9774e','#5d6a72');P(c,'M 412 262 L 507 256 L 508 282 L 411 288 Z','#f7f5ef')
    P(c,'M 610 372 L 618 285 L 672 282 L 668 370 Z','#d9774e','#5d6a72')
    for i in range(11): RR(c,192+i*50,490-i*2.2,28,24,5,'#5f86a0')
    for i in range(9): RR(c,255+i*47,414-i*1.8,26,24,5,'#5f86a0')
    for i in range(5): RR(c,322+i*46,340-i*1.6,26,20,5,'#5f86a0')
    for i in range(9): O(c,170+i*66,622-i*1.5,11,'#e9eef0')
    P(c,'M 20 720 C 100 690 160 750 240 722 C 320 695 380 750 460 722 C 540 695 600 750 680 722 C 760 695 820 750 885 715 L 870 775 C 700 800 200 800 40 770 Z','#8fbccb')
def suitcase(c):
    for x in(355,535): RR(c,x,120,16,150,6,'#7d8890','#4c565d')
    RR(c,340,100,226,34,15,'#5c666d','#3e474d');RR(c,240,245,420,520,48,'#d08a5c','#6b4630')
    for i in range(5): RR(c,300+i*66,285,20,440,10,'#b9744a')
    RR(c,226,470,448,42,10,'#8a5638','#5b3a27');RR(c,415,458,70,66,10,'#e8c987','#6b4630')
    for x in(300,560): RR(c,x,765,46,40,12,'#4c565d')
    for x,y,r,h in((345,350,44,'#5f93a8'),(560,625,50,'#e6e0cd'),(550,360,30,'#c2583f')): O(c,x,y,r,h);O(c,x,y,r*.62,'#f4efe2')
def onsen(c):
    P(c,'M 120 520 C 120 480 780 480 780 520 C 780 680 660 780 450 780 C 240 780 120 680 120 520 Z','#b8794a','#5f3d26')
    O(c,450,522,318,'#8a5638',52);O(c,450,530,296,'#a9d3d2',42);P(c,'M 130 600 C 250 640 650 640 770 600 L 755 632 C 640 672 260 672 145 632 Z','#e2b57c')
    for x in(300,450,600): 
        c.move_to(x,455);c.curve_to(x-75,390,x+75,330,x,265);c.curve_to(x-55,215,x+30,180,x+8,140);col(c,'#c9705a');c.set_line_width(38);c.set_line_cap(1);c.stroke()
def hotel(c):
    P(c,'M 170 330 L 450 160 L 730 330 L 730 380 L 170 380 Z','#546476','#38444f');RR(c,205,370,490,410,6,'#efe3cd','#6d6250');P(c,'M 130 395 L 450 205 L 770 395 L 750 420 L 150 420 Z','#5f7286','#38444f')
    for y in(445,560):
        for x in(250,375,500,615): RR(c,x,y,48,72,6,'#f5cd78','#7a5c38')
    RR(c,390,660,120,120,6,'#8a5638','#5b3a27');P(c,'M 360 648 L 540 648 L 556 690 L 344 690 Z','#c2583f','#6b3527');O(c,490,725,6,'#f0d28c')
    O(c,180,735,62,'#7c9a6c');O(c,725,740,58,'#7c9a6c')
def giftbag(c):
    P(c,'M 210 330 L 690 330 L 730 790 L 170 790 Z','#cf6f54','#6b3527');P(c,'M 600 330 L 690 330 L 730 790 L 640 790 Z','#b65a42')
    for a in(0,): 
        c.move_to(340,350);c.curve_to(330,130,560,130,560,350);col(c,'#e8d3a6');c.set_line_width(20);c.stroke()
    RR(c,300,480,270,190,12,'#f4ead2','#8a6a44');O(c,435,575,52,'#7c9a6c')
    for i in range(5): O(c,435+34*math.cos(i*1.2566-1.57),575+34*math.sin(i*1.2566-1.57),21,'#f0b8bd')
    O(c,435,575,13,'#f3d27a')
def sakura(c):
    c.move_to(90,700);c.curve_to(300,640,420,480,820,250);col(c,'#6b4b3c');c.set_line_width(26);c.stroke();c.move_to(420,520);c.curve_to(430,400,380,330,330,240);c.set_line_width(16);c.stroke();c.move_to(560,405);c.curve_to(650,440,700,480,740,570);c.set_line_width(14);c.stroke()
    for x,y,r,t in((330,250,78,0),(480,420,95,.4),(690,310,88,.9),(735,560,76,.2),(260,600,80,.7),(570,270,62,.5),(815,235,58,.1)):
        for i in range(5):
            a=t+i*1.2566;O(c,x+r*.56*math.cos(a),y+r*.56*math.sin(a),r*.46,'#f3b9c4' if i%2 else '#f7cbd2')
        O(c,x,y,r*.2,'#c9596f')
        for i in range(7): O(c,x+r*.36*math.cos(t+i*.9),y+r*.36*math.sin(t+i*.9),4,'#e2a63c')
def torii(c):
    P(c,'M 60 200 C 220 250 680 250 840 200 L 826 268 C 680 292 220 292 74 268 Z','#3e4650','#2c3238');P(c,'M 90 276 C 230 300 670 300 810 276 L 800 326 C 670 340 230 340 100 326 Z','#d4553a','#6b2f22')
    P(c,'M 230 332 L 300 334 L 280 800 L 190 800 Z','#d4553a','#6b2f22');P(c,'M 600 334 L 670 332 L 710 800 L 620 800 Z','#d4553a','#6b2f22')
    RR(c,130,405,640,54,4,'#d4553a','#6b2f22');RR(c,418,338,64,68,4,'#d4553a','#6b2f22')
    P(c,'M 184 752 L 288 752 L 290 810 L 178 810 Z','#3e4650','#2c3238');P(c,'M 612 752 L 716 752 L 722 810 L 610 810 Z','#3e4650','#2c3238')
V={'torii':('鳥居','sight',torii),'plane':('飛機','transport',plane),'shinkansen':('新幹線','transport',shinkansen),'cruise':('郵輪','transport',cruise),'suitcase':('行李箱','thing',suitcase),'onsen':('溫泉','thing',onsen),'hotel':('住宿','sight',hotel),'gift-bag':('伴手禮','thing',giftbag),'sakura':('櫻花枝','thing',sakura)}
def one(k):
    zh,cat,fn=V[k];a=surf(fn);al=a[...,3].astype(np.float32)/255;im=np.where(a[...,3:]>0,a[...,:3],247).astype(np.uint8)
    # 手抖：輕微扭曲，不要像電腦直線
    s=sum(map(ord,k));dx=noise(W,W,90,s)*2.6;dy=noise(W,W,90,s+1)*2.6;yy,xx=np.mgrid[0:W,0:W].astype(np.float32);im=cv2.remap(im,xx+dx,yy+dy,1,borderValue=(247,)*3);al=cv2.remap(al,xx+dx,yy+dy,1)
    lum=1+.07*noise(W,W,150,s+3)+(.10*(1-(yy+xx)/W))[...];im=np.clip(im*lum[...,None],0,255).astype(np.uint8)
    c,a=paint(im,al,seed=s,**STYLES['drawn']);return finish(c,a)
if __name__=='__main__':
    out=sys.argv[1];os.makedirs(out,exist_ok=True)
    for k in sys.argv[2:] or V: cv2.imwrite(f'{out}/{k}.png',one(k))
