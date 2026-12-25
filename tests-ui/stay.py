# 每天從住宿出發、回到住宿：換飯店、沒設定住宿、只有一間、跨時區飛機。python3 tests-ui/stay.py
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
SEED="""async(gap)=>{const S=TH.docs.save.bind(TH.docs),A={name:'甲飯店',lat:33.838,lng:132.761,from:1,to:1},B={name:'乙飯店',lat:34.346,lng:134.048,from:2,to:3};
const t=await S('trip',{name:'住宿測試',country:'日本',city:'高松',stage:'plan',start:'2027-04-03',end:'2027-04-06',plan:gap===2?{base:A}:{bases:gap?[A]:[A,B]}});
const X=(day,order,name,cat,x)=>S('stop',{day,order,name,cat,lat:34.33,lng:134.04+order/100,stay:60,...x},{trip:t.id});
await X(1,1,'台灣機場','交通據點',{arrive:'05:00'});await X(1,2,'高松機場','交通據點',{arrive:'11:00',move:{mode:'華航 CI1',min:175}});await X(1,3,'晚餐店','餐廳',{arrive:'18:00',move:{mode:'巴士',min:40}});
await X(2,1,'換飯店前的景點','建築・街景',{arrive:'10:00'});await X(3,1,'公園','自然・公園',{arrive:'09:00'});await X(4,1,'高松機場','交通據點',{arrive:'10:00'});return t.id}"""
errs=[]
with sync_playwright() as p:
    b=p.chromium.launch()
    def run(gap):
        c=b.new_context(viewport={'width':360,'height':740},service_workers='block',locale='zh-TW');g=c.new_page();g.on('pageerror',lambda e:errs.append(str(e)));g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED,gap);out=[]
        for k in range(1,5): g.evaluate("h=>TH.go(h)",f'#/plan/{T}/{k}');g.wait_for_timeout(400);out.append(g.inner_text('.vtl')+'｜'+g.inner_text('.ck'))
        return out
    d=run(0)
    assert '出發\n' not in d[0] and '今晚住這裡' in d[0] and d[0].count('自由活動')==1,d[0]   # 飛機跨時區不算空檔
    assert '甲飯店' in d[1] and '今天換飯店' in d[1] and '乙飯店' in d[1] and '還沒放行李就去玩' in d[1],d[1]
    assert d[2].count('乙飯店')==2 and '回到住宿' in d[2];assert '退房' in d[3] and '回到住宿' not in d[3]
    d=run(1);assert '沒有設定住宿' in d[1] and '今晚還沒設定住哪裡' in d[1] and '今晚還沒設定住哪裡' not in d[3],d
    d=run(2);assert '出發' not in d[0].split('｜')[0] and d[1].split('｜')[0].count('甲飯店')==2 and '回到住宿' not in d[3],d
assert not errs,errs;print('住宿頭尾通過')
