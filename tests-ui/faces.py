# 相簿人物：命名、勾選、一起入鏡、風景照、單張修改。python3 tests-ui/faces.py，截圖在 /tmp/shots/faces/
from playwright.sync_api import sync_playwright
import os,re,sys
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import album as A
O='/tmp/shots/faces/';os.makedirs(O,exist_ok=True)
WHO=[('#5b3a29','#c2410c'),('#222','#2563eb'),('#9ca3af','#7c3aed'),('#7c4a21','#0f766e')];X=[250,600,950,1300]   # 假人：頭髮、衣服顏色、位置
def scene(n,w,h,who):
    import base64;s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"><image href="data:image/webp;base64,{base64.b64encode(A.PIC[n%len(A.PIC)]).decode()}" width="{w}" height="{h}" preserveAspectRatio="xMidYMid slice"/></svg>'
    k=w/1600;p=''
    for i in who:
        x=X[i]*k;y=h*.55;r=95*k;c,d=WHO[i];p+=f'<g><path d="M{x-1.9*r} {h} q0 {-(h-y)+r*1.0} {1.9*r} {-(h-y)+r*1.0} q{1.9*r} 0 {1.9*r} {(h-y)-r*1.0}z" fill="{d}"/><circle cx="{x}" cy="{y-r*.18}" r="{r*1.18}" fill="{c}"/><ellipse cx="{x}" cy="{y}" rx="{r*.88}" ry="{r}" fill="#f3cfb0"/><circle cx="{x-r*.35}" cy="{y}" r="{r*.09}"/><circle cx="{x+r*.35}" cy="{y}" r="{r*.09}"/><path d="M{x-r*.3} {y+r*.4} q{r*.3} {r*.3} {r*.6} 0" stroke="#7a3b2b" stroke-width="{r*.08}" fill="none"/></g>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{s}{p}</svg>'.encode()
IT=A.IT[:62];PP=[[0,1],[],[0],[1,2],[],[0,1,2],[3],[2]];NAME={}
for n,x in enumerate(IT): x['_p']=PP[n%8];x['nf']=len(x['_p']);x['nm']=min(x['nf'],1) if n%8==2 else x['nf'];x.pop('bfid',None)
G=[('g1',0),('g2',1),('g3',2),('g4',3)]
def box(x,i): k=x['w']/1600;return [(X[i]-95)*k/x['w'],.55-95*k/x['h'],190*k/x['w'],190*k/x['h']]
def man():
    out=[]
    for x in IT:
        g=[f'g{i+1}' for i in x['_p']];w=[NAME[q] for q in g if NAME.get(q) and NAME[q]!='×'];a=sum(q not in NAME for q in g);y={k:v for k,v in x.items() if k!='_p'}
        if 'fix' in x: w,a=x['fix'],0
        if w: y['who']=w
        if a: y['ask']=a
        out.append(y)
    return dict(A.MAN,items=out,videos=[dict(id='v0',kind='video',day='2026-12-05',t='2026-12-05T08:05:00',src='iPhone',fid='F2',vid='V',dur=9,w=1600,h=1200)])
def api(a,x):
    if a=='album.manifest': return man()
    if a=='album.placeNames': return dict(names=['']*len(x['pts']))
    if a=='album.people': return dict(canEdit=True,groups=[dict(id=g,n=sum(i in y['_p'] for y in IT),name=NAME.get(g,''),faces=[dict(fid=y['fid'],w=y['w'],h=y['h'],box=box(y,i)) for y in IT if i in y['_p']][:4]) for g,i in G])
    if a=='album.faceName':
        if x['name']: NAME[x['gid']]=x['name']
        else: NAME.pop(x['gid'],None)
        return dict(gid=x['gid'],name=x['name'])
    if a=='album.faceFix':
        y=next(q for q in IT if q['id']==x['id']);y['fix']=x['names'] or [];return dict(who=y['fix'],ask=0)
with sync_playwright() as p:
    b,g=A.start(p);g.unroute('**/lh3.googleusercontent.com/**')
    g.route('**/lh3.googleusercontent.com/**',lambda r:(lambda n:r.fulfill(body=scene(n,IT[n]['w'],IT[n]['h'],IT[n]['_p']),content_type='image/svg+xml'))(int(re.search(r'/d/F(\d+)',r.request.url)[1])))
    g.expose_function('mockApi',api);g.evaluate("()=>{TH.api=(a,x)=>window.mockApi(a,x||{});TH.people.list=async()=>['爸爸','媽媽'].map(n=>({data:{name:n}}))}")
    shot=lambda n:(g.wait_for_timeout(350),g.screenshot(path=O+n+'.png'));tiles=lambda:g.locator('.pw-t').count()
    g.evaluate("TH.go('#/album/K')");g.wait_for_timeout(900);assert tiles()==63;g.click('#ph_who');g.wait_for_timeout(400);assert '還有 4 組臉沒命名' in g.inner_text('#sheet');g.click('[data-a=name]');shot('1_naming')
    g.click('[data-g=g1] [data-n="媽媽"]');g.click('[data-g=g2] [data-n="爸爸"]');g.click('[data-g=g3] [data-new]');g.fill('[data-g=g3] input','阿公');g.click('[data-g=g3] form button');g.wait_for_timeout(200);g.click('[data-g=g4] [data-n="×"]');g.wait_for_timeout(300);assert NAME=={'g1':'媽媽','g2':'爸爸','g3':'阿公','g4':'×'},NAME
    g.click('.sheet-x');g.wait_for_timeout(600);shot('2_wall');g.click('#ph_who');g.wait_for_timeout(400);assert g.locator('.fp-r').count()==3
    n=lambda f:sum(bool(f(set(x['_p']))) for x in IT)
    g.click('[data-k="媽媽"]');assert f"顯示 {n(lambda s:0 in s)} 張" in g.inner_text('#sheet');g.click('[data-k="爸爸"]');assert f"顯示 {n(lambda s:s&{0,1})} 張" in g.inner_text('#sheet');shot('3_pick');g.click('[data-all="1"]');g.click('[data-a=ok]');g.wait_for_timeout(500);assert tiles()==n(lambda s:{0,1}<=s);assert '媽媽＋爸爸 一起' in g.inner_text('.ph-f');shot('4_filtered')
    # 看大圖：名字、只改這一張
    g.click('.pw-t');g.wait_for_timeout(500);assert '媽媽、爸爸' in g.inner_text('.av-who');shot('5_view');g.click('.av-who');g.wait_for_timeout(300);shot('6_fix');g.click('#fx [data-n="爸爸"]');g.click('#fx_ok');g.wait_for_timeout(300);assert g.inner_text('.av-who')=='媽媽';g.click('.av-x');g.wait_for_timeout(300)
    g.click('#ph_who');g.wait_for_timeout(300);g.click('[data-a=clear]');g.wait_for_timeout(300)
    for kd,f,lb in (('view',lambda s:not s,'風景'),('solo',lambda s:len(s)==1,'一個人'),('group',lambda s:len(s)>1,'合照')):
        g.click('#ph_who');g.wait_for_timeout(300);g.click(f'[data-kind={kd}]');assert f'{lb} {n(f)}' in g.inner_text(f'[data-kind={kd}]');shot('7_'+kd);g.click('[data-a=ok]');g.wait_for_timeout(400);assert tiles()==n(f),(kd,tiles());assert lb in g.inner_text('.ph-f')
    shot('8_group_wall');g.click('#ph_who');g.wait_for_timeout(300);g.click('[data-k="媽媽"]');g.click('[data-kind=solo]');g.click('[data-a=ok]');g.wait_for_timeout(400);assert '一個人・媽媽' in g.inner_text('.ph-f'),g.inner_text('.ph-f');assert 0<tiles()<=n(lambda s:s=={0}),tiles();g.click('#ph_clr');g.wait_for_timeout(400);assert tiles()==63 and not g.locator('.ph-f').count()
    # 還沒辨識過的旅程：沒有「人物」鈕，跟以前一樣
    for x in IT: x['_p']=[];x.pop('fix',None);x.pop('nf',None);x.pop('nm',None)
    g.evaluate("TH.go('#/album')");g.wait_for_timeout(200);g.evaluate("TH.go('#/album/K2')");g.wait_for_timeout(700);assert not g.locator('#ph_who').count()
    assert not g.errs,g.errs;print('人物 通過')
