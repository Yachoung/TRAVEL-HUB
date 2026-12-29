# 手繪手帳：整趟是每天的彙整、每天要詳細、票券代號不外流、很長的旅程不超過畫布上限。python3 tests-ui/journal.py，截圖在 /tmp/shots/journal/
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,base64
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O='/tmp/shots/journal/';os.makedirs(O,exist_ok=True)
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1)
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs),mk=async(name,n,L)=>{const t=await S('trip',{name,city:'高松',country:'日本',start:'2027-04-03',end:'2027-04-'+String(2+n).padStart(2,'0'),stage:'plan',plan:{base:{name:'站前飯店',lat:34.34,lng:134.04}}});for(let d=1;d<=n;d++)for(let i=0;i<L.length;i++)await S('stop',{day:d,order:i+1,lat:34.33+i/90,lng:134.04+d/90,stay:60,...L[i]},{trip:t.id});return t.id};
const a=await mk('示範',2,[{name:'早餐：飯店內',cat:'餐廳',meal:'早餐',arrive:'07:00',note:'早餐備註'},{name:'栗林公園',cat:'自然・公園',must:true,arrive:'09:00',note:'4 月開到 18:30',guide:{hook:'一句特色',open:'開場介紹',stops:[{h:'飛來峰',x:'上來看全景'}],tip:'南庭最精華',src:[{name:'觀光廳',url:'https://example.com'}]},do:[{t:'看',x:'掬月亭',min:20}],more:[{name:'備案甲',x:'下雨去'}]},{name:'燒肉 小店',cat:'餐廳',arrive:'18:00',needBook:true,move:{mode:'琴電',min:45,note:'08:12 → 08:57'}},{name:'神秘小館',cat:'餐廳'}]);
const st=(await TH.docs.list('stop',{trip:a}))[0];await S('booking',{name:'票',type:'門票',ref:st.id,confirmCode:'SECRET99'},{trip:a});await S('note',{target:st.id,text:'家人的筆記'},{trip:a});
const b=await mk('很長的旅程',20,Array.from({length:9},(_,i)=>({name:'景點 '+i,cat:'建築・街景',note:'這是一段說明文字'.repeat(6),guide:{hook:'特色'.repeat(12),open:'介紹'.repeat(120),stops:[{h:'重點',x:'內容'.repeat(80)},{h:'重點',x:'內容'.repeat(80)}],src:[]}})));return [a,b]}"""
HOOK="()=>{const f=CanvasRenderingContext2D.prototype.fillText;window.TX=[];CanvasRenderingContext2D.prototype.fillText=function(t,x,y){if(this.canvas.width>1)window.TX.push(t);return f.apply(this,arguments)}}"
errs=[]
with sync_playwright() as p:
    ex='/usr/bin/google-chrome';br=p.chromium.launch(**({'executable_path':ex,'args':['--no-sandbox']} if os.path.exists(ex) else {}))
    g=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei').new_page();g.on('pageerror',lambda e:errs.append(str(e)))
    g.goto('http://127.0.0.1:8765/');A,B=g.evaluate(SEED);g.evaluate(HOOK)
    def go(t,d):
        g.evaluate("h=>{window.TX=[];TH.go(h)}",'#/journal/%s/%s'%(t,d));g.wait_for_function("d=>{const c=document.getElementById('jc');return c&&c.dataset.ready===d}",arg=str(d),timeout=20000)
        open(O+('a' if t==A else 'b')+str(d)+'.jpg','wb').write(base64.b64decode(g.evaluate("()=>jc.toDataURL('image/jpeg',.8)").split(',')[1]));return '|'.join(g.evaluate('TX')),g.evaluate('[jc.width,jc.height]')
    t,_=go(A,0)
    for w in ('DAY 1','DAY 2','07:00','早餐：飯店內','栗林公園','一句特色','琴電','燒肉 小店（要先訂）','神秘小館','今晚住'): assert w in t,('整趟少了',w,t)
    assert '早餐備註' not in t
    t,_=go(A,1)
    for w in ('09:00 – 10:00','必去','一句特色','4 月開到 18:30','開場介紹','掬月亭（約 20 分）','1. 飛來峰','上來看全景','南庭最精華','備案甲：下雨去','08:12 → 08:57','要先訂','觀光廳'): assert w in t,('每天少了',w,t)
    assert 'SECRET99' not in t and '家人的筆記' not in t,t
    for d in (0,1): _,z=go(B,d);assert z[0]*z[1]<=12.1e6 and z[1]<=16000,z;print('長旅程',d,z)
    W=lambda s,w:g.evaluate("([s,w])=>TH.journalPages.wrap(t=>t.length*10,s,w)",[s,w])
    assert W('搭 14:50 出發',50)==['搭','14:50','出發'] or '14:50' in ' '.join(W('搭 14:50 出發',50));assert all(l[0] not in '，。）' for l in W('一二三四五，六七八九十。甲乙丙丁）',50))
    assert ''.join(W('甲'*37,50))=='甲'*37 and ''.join(W('a'*33,50))=='a'*33
    assert not errs,errs;print('手帳通過')
