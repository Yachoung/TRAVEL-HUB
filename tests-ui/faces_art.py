# 測試用的假人照片（不是真人）：頭髮、衣服顏色不同
import base64,os
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIC=[open(f'{R}/img/scenes/{n}.webp','rb').read() for n in ('castle','garden','town','sakura','museum','onsen','sea')]
WHO=[('#222','#2563eb'),('#5b3a29','#c2410c'),('#9ca3af','#7c3aed'),('#6b4f3a','#0f766e')];X=[300,650,1000,1300]
def box(i): return [(X[i]-105)/1600,.55-115/1200,210/1600,230/1200]
def scene(who,n):
    p=''
    for i in who:
        x,y,r=X[i],660,105;c,d=WHO[i];p+=f'<g><path d="M{x-2*r} 1200 q0 {-(1200-y)+r} {2*r} {-(1200-y)+r} q{2*r} 0 {2*r} {1200-y-r}z" fill="{d}"/><circle cx="{x}" cy="{y-20}" r="{r*1.18}" fill="{c}"/><ellipse cx="{x}" cy="{y}" rx="{r*.88}" ry="{r}" fill="#f3cfb0"/><circle cx="{x-35}" cy="{y}" r="9"/><circle cx="{x+35}" cy="{y}" r="9"/><path d="M{x-30} {y+42} q30 30 60 0" stroke="#7a3b2b" stroke-width="8" fill="none"/></g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1600 1200" width="1600" height="1200"><image href="data:image/webp;base64,{base64.b64encode(PIC[n%7]).decode()}" width="1600" height="1200" preserveAspectRatio="xMidYMid slice"/>{p}</svg>'.encode()
