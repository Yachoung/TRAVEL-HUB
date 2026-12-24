"""沒有照片的地方：自己構圖的原創場景，再用同一種筆觸上色（不描任何照片或圖）"""
import cairocffi as C,random,math,sys
from draw import *
from vec import col,P,RR,O,G
W,H=1300,740
def sky(c,a,b,h=H):
    G(c,0,0,0,h,(0,a),(1,b));c.rectangle(0,0,W,h);c.fill()
def cloud(c,x,y,s,r,f='#ffffff',a=.8):
    for i in range(9): c.save();c.translate(x+r.uniform(-90,90)*s,y+r.uniform(-12,12)*s);c.scale(1,.42);c.arc(0,0,r.uniform(28,58)*s,0,7);c.restore();col(c,f,a*.5);c.fill()
def ridge(c,y,amp,f,r,base=H,k=5,x0=0,x1=W):
    ph=[(r.uniform(.002,.012),r.uniform(0,7),r.uniform(.3,1)) for _ in range(k)];c.new_path();c.move_to(x0,base)
    for x in range(int(x0),int(x1)+1,6):
        e=min(1,(x-x0)/120 if x0>0 else 1,(x1-x)/120 if x1<W else 1);c.line_to(x,y-(sum(a*math.sin(x*w+p) for w,p,a in ph)/k*1.6+.6)*amp*max(e,0)**.6)
    c.line_to(x1,base);c.close_path();col(c,f);c.fill()
def blob(c,x,y,s,fs,r,n=26):
    """一團樹葉：下面深上面亮"""
    for i in range(n):
        t=i/n;a=r.uniform(0,7);d=r.random()**.5*s;O(c,x+math.cos(a)*d,y+math.sin(a)*d*.62-t*s*.28,r.uniform(.14,.3)*s,fs[min(len(fs)-1,int(t*len(fs)))])
def pine(c,x,y,s,r,lean=0,fs=('#2f5146','#46705a','#6b9070','#8fae82')):
    c.set_line_cap(1);px,py=x,y
    for i in range(7):
        nx,ny=x+lean*s*(i+1)/7+r.uniform(-.05,.05)*s,y-s*(i+1)/7;col(c,'#6d5140');c.set_line_width(s*.09*(1-i/9));c.move_to(px,py);c.line_to(nx,ny);c.stroke();px,py=nx,ny
        if i>1:
            for sd in(-1,1):
                w=s*(.42-.035*i);bx,by=nx+sd*w*.55,ny+r.uniform(-.02,.05)*s;c.set_line_width(s*.025);col(c,'#6d5140');c.move_to(nx,ny);c.line_to(bx,by);c.stroke()
                for j in range(9):
                    t=j/9;c.save();c.translate(bx+r.uniform(-.5,.5)*w,by-t*s*.07);c.scale(1,.34);c.arc(0,0,r.uniform(.2,.36)*w,0,7);c.restore();col(c,fs[int(t*4)]);c.fill()
    blob(c,px,py+s*.03,s*.2,fs,r,14)
def water(c,y0,y1,a,b,r,n=150,hi='#f4f8f4',lo='#4f8596'):
    G(c,0,y0,0,y1,(0,a),(1,b));c.rectangle(0,y0,W,y1-y0);c.fill();c.set_line_cap(1)
    for i in range(n):
        t=r.random()**1.4;y=y0+4+t*(y1-y0-6);x=r.uniform(0,W);l=(14+t*95)*r.uniform(.5,1);col(c,hi if r.random()<.55 else lo,.55);c.set_line_width(1.5+t*3.4);c.move_to(x,y);c.curve_to(x+l*.3,y-2-t*4,x+l*.7,y+2+t*4,x+l,y);c.stroke()
def isle(c,x,y,w,h,r,n):
    pts=[(x-w/2,y)];m=9
    for i in range(1,m): pts.append((x-w/2+w*i/m,y-h*(.62+.38*math.sin(math.pi*i/m))*r.uniform(.82,1.05)))
    pts.append((x+w/2,y));c.new_path();c.move_to(*pts[0]);[c.line_to(*p) for p in pts[1:]];c.close_path();col(c,'#c9b294');c.fill_preserve();col(c,'#7c6552');c.set_line_width(3);c.stroke()
    for i in range(14):
        xx=r.uniform(x-w*.42,x+w*.42);yy=y-r.uniform(.1,.7)*h;col(c,r.choice(['#a88d71','#e2d1b6','#937a62']),.8);c.set_line_width(4);c.move_to(xx,yy);c.line_to(xx+r.uniform(8,30),yy+r.uniform(-4,4));c.stroke()
    for i in range(1,m): blob(c,pts[i][0],pts[i][1],w/m*.75,('#35594b','#527b5f','#7d9e74'),r,12)
    for i in range(n): p=pts[r.randint(2,m-2)];pine(c,p[0]+r.uniform(-10,10),p[1]+6,r.uniform(.75,1.15)*h*.95,r,r.uniform(-.35,.35))
def roof(c,x,y,w,h,ov,f='#56656f',e='#2f3c45',gable=True):
    P(c,f'M {x-w/2-ov} {y} C {x-w/2-ov*.2} {y-h*.25} {x-w*.36} {y-h*.7} {x-w*.3} {y-h} L {x+w*.3} {y-h} C {x+w*.36} {y-h*.7} {x+w/2+ov*.2} {y-h*.25} {x+w/2+ov} {y} L {x+w/2} {y+7} L {x-w/2} {y+7} Z',f,e)
    c.set_line_width(2.5)
    for i in range(1,14):
        t=i/14;col(c,'#7f8f98',.8);c.move_to(x-w*.3+w*.6*t,y-h+3);c.line_to(x-w/2-ov*.6+(w+ov*1.2)*t,y-2);c.stroke()
    if gable: P(c,f'M {x-w*.17} {y-2} L {x} {y-h*.92} L {x+w*.17} {y-2} Z','#eceae2',e);P(c,f'M {x-w*.21} {y+2} L {x} {y-h*1.08} L {x+w*.21} {y+2} L {x+w*.16} {y+2} L {x} {y-h*.84} L {x-w*.16} {y+2} Z',f,e)
def wall(c,x,y,w,h,n):
    P(c,f'M {x-w/2} {y} L {x-w/2} {y-h} L {x+w/2} {y-h} L {x+w/2} {y} Z','#f3f0e7','#4a5660');RR(c,x-w/2,y-h*.38,w,h*.38,1,'#59636a')
    for i in range(n): RR(c,x-w/2+w*(i+.5)/n-6,y-h*.82,12,h*.32,2,'#3d4950')
def stones(c,x,y,wt,wb,h,r):
    P(c,f'M {x-wb/2} {y} C {x-wb/2+(wb-wt)*.32} {y-h*.4} {x-wt/2} {y-h*.8} {x-wt/2} {y-h} L {x+wt/2} {y-h} C {x+wt/2} {y-h*.8} {x+wb/2-(wb-wt)*.32} {y-h*.4} {x+wb/2} {y} Z','#a9a598','#5d6263');c.save()
    for j in range(6):
        yy=y-h*(j+.5)/6;ww=wb+(wt-wb)*((j+.5)/6)**.7
        for i in range(int(ww/26)):
            RR(c,x-ww/2+5+i*26+r.uniform(-3,3),yy-h/14,22,h/7.5,5,r.choice(['#c3beaf','#98968c','#b2ab9b','#d0cabb','#8a8b85']))
    c.restore()
def castle(c,x,y,s,r):
    c.save();c.translate(x,y);c.scale(s,s);stones(c,0,0,270,350,95,r);stones(c,-235,6,170,220,70,r)
    wall(c,-235,-64,140,52,5);roof(c,-235,-112,140,44,26,gable=False);wall(c,0,-95,240,68,8);roof(c,0,-158,240,60,34);wall(c,0,-205,176,56,6);roof(c,0,-256,176,52,30);wall(c,0,-300,116,46,4);roof(c,0,-342,116,54,30)
    RR(c,-46,-404,92,9,4,'#3f4d57');P(c,'M -46 -402 C -58 -414 -52 -426 -40 -428 C -44 -418 -38 -410 -34 -402 Z','#d2a94e','#5b4a2a');P(c,'M 46 -402 C 58 -414 52 -426 40 -428 C 44 -418 38 -410 34 -402 Z','#d2a94e','#5b4a2a');c.restore()
def leafb(c,x,y,a,s,f,e):
    c.save();c.translate(x,y);c.rotate(a);P(c,f'M 0 0 C {s*.25} {-s*.34} {s*.75} {-s*.3} {s} 0 C {s*.75} {s*.26} {s*.25} {s*.28} 0 0 Z',f,e);col(c,e,.8);c.set_line_width(2.5);c.move_to(0,0);c.line_to(s*.9,0);c.stroke();c.restore()
def shikoku(c):
    r=random.Random(4);sky(c,'#a9cfe0','#f7ecd8',430);[cloud(c,x,y,s,r) for x,y,s in((230,110,1.3),(560,190,.8),(1010,80,1.1),(1180,210,.7))]
    ridge(c,345,46,'#b4c8d2',r,430);ridge(c,372,34,'#94b3b9',r,430,x0=420);ridge(c,390,26,'#7fa39f',r,430,x1=520)
    water(c,392,740,'#9fcad0','#4f93a6',r,190)
    for x,y,w,h in((610,440,170,44),(815,418,110,28),(505,415,80,20)): 
        ridge(c,y-h*.4,h,'#6f9a80',r,y,x0=x-w/2,x1=x+w/2);[blob(c,r.uniform(x-w*.36,x+w*.36),y-h*r.uniform(.3,.9),h*.4,('#4a7562','#6d9674','#93b387'),r,10) for _ in range(9)]
    # 渡輪
    c.save();c.translate(200,14)
    P(c,'M 600 545 L 850 538 C 846 566 832 584 814 590 L 636 592 C 616 584 604 566 600 545 Z','#f4f1e8','#4c5b66');P(c,'M 603 556 L 847 550 C 842 572 830 586 814 590 L 636 592 C 618 586 608 572 603 556 Z','#c8694c');RR(c,650,506,140,36,6,'#f7f4ec','#4c5b66');RR(c,676,476,84,32,6,'#f7f4ec','#4c5b66');RR(c,704,448,30,30,4,'#c8694c','#4c5b66');[RR(c,662+i*20,516,11,13,3,'#4c6478') for i in range(6)]
    col(c,'#ffffff',.8);c.set_line_width(6);c.move_to(560,600);c.curve_to(660,612,780,604,880,596);c.stroke()
    # 城山
    c.restore();c.save();c.translate(225,0)
    c.new_path();c.move_to(-240,750);c.line_to(-240,470);c.curve_to(-120,400,60,325,300,330);c.curve_to(430,336,500,420,560,560);c.curve_to(590,640,640,700,700,750);c.close_path();col(c,'#5f8a6c');c.fill()
    castle(c,275,352,.72,r)
    for i in range(470):
        t=i/470;x=r.uniform(-240 if t>.27 else -30-780*t,330+325*t**.75);y=362+t*375;blob(c,x,y+10,28+34*t,r.choice([('#33594a','#4d7a5d','#76a072'),('#3c6650','#5f8d66','#8fb47e'),('#456f4e','#749a62','#a8bf7c')]),r,11)
    for x,y,s in((60,420,120),(520,560,130)): pine(c,x,y,s,r,.12)
    c.restore()
    # 柑橘枝
    c.set_line_cap(1);col(c,'#6d5140');c.set_line_width(13);c.move_to(1320,250);c.curve_to(1220,270,1130,330,1050,335);c.stroke();c.set_line_width(8);c.move_to(1190,300);c.curve_to(1160,380,1130,420,1090,450);c.stroke()
    for i in range(30):
        t=r.random();x,y=(1310-250*t,255+85*t) if i%3 else (1190-95*t,300+145*t);leafb(c,x,y,r.uniform(0,6.3),r.uniform(62,98),r.choice(['#3f7455','#5a8f61','#7fab6b','#2f5f4a']),'#27493b')
    for x,y in((1230,372),(1130,405),(1062,362),(1088,492),(1185,455)):
        O(c,x,y,45,'#c56a24');O(c,x-3,y-4,41,'#e98a33');O(c,x-12,y-14,24,'#f6ab52');O(c,x-17,y-20,9,'#fde0a8');O(c,x+3,y-39,6,'#4d6b3d')
def sapporo(c):
    r=random.Random(9);sky(c,'#8fb4d6','#fbe9dc',560);[cloud(c,x,y,s,r,'#fff8f2') for x,y,s in((200,120,1.2),(1050,90,1.3),(860,200,.8))]
    ridge(c,440,70,'#c3d1de',r,600);ridge(c,470,30,'#a9bccb',r,600)
    # 遠處樓房
    for i in range(16):
        x=i*86+r.uniform(-12,12);h=r.uniform(70,170);RR(c,x,560-h,r.uniform(54,80),h,2,r.choice(['#b9c3cc','#cdc6c1','#a7b4bf','#c8b8ad']));[RR(c,x+9+a*17,560-h+14+b*22,8,11,1,r.choice(['#fbe3a6','#8495a2','#f4d18a'])) for a in range(3) for b in range(int(h/24)-1)];RR(c,x-2,560-h-6,62,9,4,'#fbfaf6')
    G(c,0,550,0,740,(0,'#eef1f4'),(1,'#d3deea'));c.rectangle(0,545,W,200);c.fill()
    # 雪樹
    def bare(x,y,s,a=-math.pi/2,d=0):
        if d>5 or s<7:return
        x2,y2=x+math.cos(a)*s,y+math.sin(a)*s;c.set_line_cap(1);col(c,'#6b5a52');c.set_line_width(max(2,s*.16));c.move_to(x,y);c.line_to(x2,y2);c.stroke();col(c,'#ffffff');c.set_line_width(max(2,s*.07));c.move_to(x-1,y-s*.07);c.line_to(x2-1,y2-s*.07);c.stroke()
        for k in(-1,1): bare(x2,y2,s*r.uniform(.66,.8),a+k*r.uniform(.25,.6),d+1)
        if d>2: O(c,x2,y2,r.uniform(5,11),'#fbfcfd')
    bare(150,640,92);bare(1190,650,96);bare(985,600,58)
    def fir(x,y,s):
        RR(c,x-s*.04,y-s*.1,s*.08,s*.12,2,'#6d5140')
        for i in range(6):
            t=i/6;w=s*.36*(1-t*.86);yy=y-s*.08-t*s*.86;P(c,f'M {x-w} {yy} L {x} {yy-s*.3} L {x+w} {yy} L {x+w*.5} {yy+s*.035} L {x} {yy-s*.01} L {x-w*.5} {yy+s*.035} Z',('#3f6459','#507a69')[i%2],'#2f4a42');P(c,f'M {x-w*.86} {yy-s*.02} L {x} {yy-s*.3} L {x+w*.72} {yy-s*.05} L {x+w*.3} {yy-s*.075} L {x-w*.1} {yy-s*.045} L {x-w*.45} {yy-s*.06} Z','#f8fafb')
    fir(330,650,250);fir(300,680,180);fir(1075,680,230);fir(60,700,170)
    # 木造鐘樓（泛稱，原創比例）
    e='#5b4a42';x=690;RR(c,x-240,430,480,215,3,'#f5f0e4',e)
    for i in range(13): col(c,'#d8cfbf');c.set_line_width(2.5);c.move_to(x-238,446+i*15.5);c.line_to(x+238,446+i*15.5);c.stroke()
    RR(c,x-240,526,480,10,1,'#a9604a')
    for i in range(6):
        if i in(2,3):continue
        for yy in(456,552): RR(c,x-214+i*78,yy,38,56,3,'#a9604a',e);RR(c,x-207+i*78,yy+7,24,42,2,'#fbe0a0');RR(c,x-197+i*78,yy+7,4,42,0,'#a9604a')
    P(c,f'M {x-268} 436 L {x-205} 352 L {x+205} 352 L {x+268} 436 Z','#a4513f',e);P(c,f'M {x-268} 432 L {x-205} 346 C {x-90} 336 {x+90} 336 {x+205} 346 L {x+262} 424 C {x+190} 408 {x+150} 432 {x+90} 412 C {x+20} 396 {x-40} 426 {x-110} 410 C {x-180} 398 {x-210} 430 {x-268} 432 Z','#fbfcfd','#aab6c0')
    RR(c,x-82,404,164,242,2,'#f5f0e4',e);P(c,f'M {x-98} 408 L {x} 330 L {x+98} 408 Z','#a4513f',e);P(c,f'M {x-100} 402 L {x} 322 L {x+100} 402 L {x+70} 396 L {x} 344 L {x-70} 396 Z','#fbfcfd','#aab6c0')
    RR(c,x-38,560,76,86,3,'#8a4738',e);RR(c,x-28,572,24,40,2,'#fbe0a0');RR(c,x+4,572,24,40,2,'#fbe0a0');RR(c,x-26,440,52,70,3,'#a9604a',e);RR(c,x-18,448,36,54,2,'#fbe0a0')
    RR(c,x-56,190,112,160,2,'#f5f0e4',e);[ (col(c,'#d8cfbf'),c.set_line_width(2.5),c.move_to(x-54,204+i*15),c.line_to(x+54,204+i*15),c.stroke()) for i in range(10)]
    O(c,x,262,42,e);O(c,x,262,37,'#fffaf0');col(c,'#3b3b40');c.set_line_width(6);c.move_to(x,262);c.line_to(x,235);c.move_to(x,262);c.line_to(x+19,272);c.stroke()
    for i in range(12): O(c,x+31*math.cos(i*math.pi/6),262+31*math.sin(i*math.pi/6),2.6,'#3b3b40')
    RR(c,x-66,178,132,16,2,'#a9604a',e);P(c,f'M {x-74} 180 L {x} 78 L {x+74} 180 Z','#a4513f',e);P(c,f'M {x-76} 176 L {x} 70 L {x+70} 168 C {x+44} 158 {x+30} 142 {x+6} 150 C {x-22} 158 {x-40} 178 {x-76} 176 Z','#fbfcfd','#aab6c0');RR(c,x-3,40,6,40,2,e)
    # 路燈、小雪人、雪堆
    for lx in(425,955): RR(c,lx-4,500,8,190,3,'#46535d');O(c,lx,484,30,'#fbe7b4');RR(c,lx-15,466,30,36,6,'#fdd98a','#46535d');P(c,f'M {lx-24} 468 L {lx} 444 L {lx+24} 468 Z','#fbfcfd','#46535d')
    for y,a,f in((668,16,'#e3eaf1'),(694,20,'#eff3f7'),(722,14,'#ffffff')): ridge(c,y,a,f,r,H+10)
    O(c,850,672,42,'#c5d2de');O(c,848,670,40,'#ffffff');O(c,850,608,24,'#c5d2de');O(c,848,606,23,'#ffffff');RR(c,824,622,50,11,5,'#b9473a');RR(c,858,628,11,34,5,'#b9473a');O(c,840,602,4,'#33373c');O(c,856,602,4,'#33373c');P(c,'M 848 609 L 868 613 L 848 616 Z','#e08a3c')
def pineisles(c):
    r=random.Random(12);sky(c,'#a6cadd','#fae7d2',400);[cloud(c,x,y,s,r) for x,y,s in((180,90,1.2),(700,130,1),(1130,80,1.2))]
    ridge(c,335,30,'#b7c9d3',r,400);ridge(c,356,20,'#97b2b9',r,400,x0=300);water(c,358,740,'#b2d3d3','#5a9aa8',r,200)
    for x,y,w,h,n in((520,392,120,26,2),(700,402,90,20,1),(1190,400,170,30,3),(330,430,190,46,3)): isle(c,x,y,w,h,r,n)
    isle(c,880,500,330,92,r,6);isle(c,610,470,110,48,r,2)
    # 紅橋通到小島，島上小佛堂
    isle(c,190,640,470,150,r,4)
    for k,(f,w) in enumerate((('#7a3428',20),('#c0503d',13))): col(c,f);c.set_line_width(w);c.move_to(395,600);c.curve_to(560,520,720,520,1010,640);c.stroke()
    for i in range(15):
        t=i/14;b=lambda a,d,e,f:(1-t)**3*a+3*(1-t)**2*t*d+3*(1-t)*t*t*e+t**3*f;x,y=b(395,560,720,1010),b(600,520,520,640);RR(c,x-4,y-46,8,46,2,'#c0503d','#7a3428')
        if i%3==1: RR(c,x-6,y+4,12,64,2,'#a8463a','#7a3428')
    for o,w in((-40,8),(-22,5)): col(c,'#c0503d');c.set_line_width(w);c.move_to(395,600+o);c.curve_to(560,520+o,720,520+o,1010,640+o);c.stroke()
    c.new_path();c.move_to(880,760);c.curve_to(930,650,1010,610,1130,605);c.line_to(1310,590);c.line_to(1310,760);c.close_path();col(c,'#cbb596');c.fill();
    for i in range(60): blob(c,r.uniform(960,1310),r.uniform(650,745),34,('#35594b','#527b5f','#8aa979'),r,10)
    x,y=195,520;RR(c,x-78,y-66,156,70,2,'#8a6a50','#4c3a30');[RR(c,x-70+i*38,y-58,26,54,1,'#e9dcc0','#4c3a30') for i in range(4)];RR(c,x-96,y+2,192,12,2,'#9c7b5e','#4c3a30');roof(c,x,y-62,150,78,48,'#5d6b70','#2f3c45',False);RR(c,x-8,y-156,16,20,3,'#5d6b70','#2f3c45')
    pine(c,60,560,250,r,.25);pine(c,345,570,190,r,.2);pine(c,1180,640,330,r,-.3)
V={'seto-castle':(shikoku,'瀨戶內海與城'),'snow-town':(sapporo,'雪國鐘樓'),'pine-isles':(pineisles,'松島海灣')}
def flakes(c):
    r=np.random.default_rng(5);h,w=c.shape[:2]
    for i in range(170):
        x,y,q=r.uniform(0,w),r.uniform(0,h*.93),r.uniform(1.8,6);y0,y1,x0,x1=[int(v) for v in(max(y-14,0),min(y+14,h),max(x-14,0),min(x+14,w))];yy,xx=np.mgrid[y0:y1,x0:x1];a=np.clip(q-np.hypot(xx-x,yy-y)+.5,0,1)[...,None]*.92;c[y0:y1,x0:x1]=c[y0:y1,x0:x1]*(1-a)+a*np.array([1,.995,.985])
    return c
def render(k):
    s=C.ImageSurface(C.FORMAT_ARGB32,W,H);V[k][0](C.Context(s));return np.frombuffer(s.get_data(),np.uint8).reshape(H,W,4)[...,:3].copy()
def one(k):
    im=render(k);cv2.imwrite(f'/tmp/raw_{k}.png',im);c,_=paint(im,None,R=6,ink=.8,light=.16,sat=1.0,seed=len(k)*7,line=1.3,contrast=.75);c=flakes(c.copy()) if k=='snow-town' else c;cv2.imwrite(f'full/{k}.png',(c*255).astype(np.uint8))
if __name__=='__main__':
    for k in sys.argv[1:] or V: one(k)
