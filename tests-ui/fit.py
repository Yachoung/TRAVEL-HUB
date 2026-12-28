"""收藏排進已經排好的行程：入口、自動找最順路、改法、寫入、復原、查好的船班要保留（使用者 12/28）。python3 tests-ui/fit.py，截圖在 /tmp/shots/fit/"""
import subprocess, time, atexit, os
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); O = '/tmp/shots/fit/'; os.makedirs(O, exist_ok=True)
sv = subprocess.Popen(['node', 'backend/tests/server.js'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=R); atexit.register(sv.kill); time.sleep(1)
SEED = """async()=>{const S=TH.docs.save.bind(TH.docs),B={name:'飯店',lat:34.3462,lng:134.0481};const t=await S('trip',{name:'四國測試',country:'日本',city:'高松',start:'2028-04-03',end:'2028-04-05',stage:'plan',plan:{bases:[{...B,from:1,to:2}]}});
const X=(day,order,name,cat,lat,lng,x)=>S('stop',{day,order,name,cat,stay:60,lat,lng,geoLevel:'精準',...x},{trip:t.id});
await X(1,1,'栗林公園','自然・公園',34.3299,134.0458,{arrive:'10:00',stay:90,must:true});await X(1,2,'午餐 上原屋','餐廳',34.3271,134.0454,{arrive:'12:00',stay:45});
await X(2,1,'早餐','餐廳',34.3462,134.0481,{arrive:'07:00',stay:30,meal:'早餐'});await X(2,2,'小豆島 橄欖公園','自然・公園',34.4728,134.2736,{arrive:'10:30',stay:90,move:{mode:'渡輪',min:150,note:'07:50 → 08:50 高松港'}});await X(2,3,'午餐 琴平烏龍麵','餐廳',34.1870,133.8179,{arrive:'14:00',stay:45,move:{mode:'渡輪',min:120}});await X(2,4,'四國村','美術館・博物館',34.3441,134.1084,{arrive:'16:00',stay:60,must:true});await X(2,5,'訂好的燒肉','餐廳',34.3434,134.0487,{arrive:'18:00',stay:75,needBook:true});
await X(3,1,'高松機場','交通據點',34.2149,134.0147,{arrive:'10:20',stay:60});
const P=(name,type,lat,lng,x)=>S('place',{name,type,city:'高松',tags:[],lat,lng,status:'已確認',...x},{trip:null});
await P('栗林公園','景點',34.3299,134.0458);await P('公園旁的庭園','景點',34.3305,134.0470,{dwell:{min:30,max:30,v:2}});await P('本家 わら家','餐廳',34.3437,134.1082);await P('港邊飯店','住宿',34.35,134.05);await P('東京的店','餐廳',35.68,139.76);await P('沒定位的','景點',null,null);return t.id}"""
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_context(viewport=dict(width=393, height=852), device_scale_factor=2, service_workers='block').new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('dialog', lambda d: d.accept())
    g.goto('http://localhost:8765/'); g.wait_for_timeout(1000); T = g.evaluate(SEED); snap = lambda: g.evaluate("async T=>(await TH.docs.list('stop',{trip:T})).map(s=>[s.data.day,s.data.order,s.data.name,s.data.arrive||'',s.data.stay,(s.data.move||{}).min||0]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])", T); was = snap()
    # 入口：收藏頁整批、單張卡片；住宿和沒定位的沒有按鈕；已排的顯示在哪天
    g.evaluate("TH.go('#/explore')"); g.wait_for_selector('#x_fit'); g.wait_for_timeout(500); g.screenshot(path=O + '收藏.png'); C = {c.query_selector('.pt b').inner_text(): c for c in g.query_selector_all('.pcd')}
    assert C['公園旁的庭園'].query_selector('[data-fit]') and not C['港邊飯店'].query_selector('[data-fit]') and not C['沒定位的'].query_selector('[data-fit]') and '已在 Day 1' in C['栗林公園'].inner_text() and not C['栗林公園'].query_selector('[data-fit]')
    C['公園旁的庭園'].query_selector('[data-fit]').click(); g.wait_for_selector('#fit'); assert g.evaluate("location.hash").count('/') == 4; t = g.inner_text('#fit'); assert 'Day 1' in t and '公園旁的庭園' in t and '把這 1 個加進行程' in t, t
    g.click('#ft_all'); g.wait_for_function("/わら家/.test(document.querySelector('#view').textContent)"); t = g.inner_text('#fit'); g.screenshot(path=O + '全部.png', full_page=True)
    assert 'Day 1 已經有了' in t and '是住宿' in t and '東京的店' not in t; assert '換掉「午餐 琴平烏龍麵」' in t and 'Day 2 最順路' in t, t; assert snap() == was, '還沒按就改了'
    g.locator('[data-fx]', has_text='換掉').click(); g.wait_for_function("/把這 2 個/.test(document.querySelector('#view').textContent)"); g.screenshot(path=O + '選好.png', full_page=True); g.click('#ft_ok'); g.wait_for_function("()=>/^#\\/plan\\/[^/]+(\\/\\d)?$/.test(location.hash)"); g.wait_for_timeout(600)
    now = snap(); D = lambda d: [x[2] for x in now if x[0] == d]; assert D(1) == ['栗林公園', '公園旁的庭園', '午餐 上原屋'] or D(1)[0] == '公園旁的庭園', now; assert D(2) == ['早餐', '小豆島 橄欖公園', '本家 わら家', '四國村', '訂好的燒肉'] and D(0) == ['午餐 琴平烏龍麵'], now
    w = [x for x in now if x[2] == '本家 わら家'][0]; assert w[5] >= 120, '渡輪時間不見了'; assert [x for x in now if x[2] == '訂好的燒肉'][0][3] == '18:00'; assert [x for x in now if '小豆島' in x[2]][0][3:] == ['10:30', 90, 150]; assert g.evaluate("async T=>{const p=(await TH.docs.list('stop',{trip:T})).find(s=>s.data.name==='本家 わら家');return !!p.data.pid}", T)
    # 復原
    assert '回到加收藏之前' in g.inner_text('#view'), g.inner_text('#view')[-300:]; g.click('#auto_undo'); g.wait_for_timeout(1200); assert snap() == was, snap()
    # 排行程頁也有入口；整趟重排會先放待排
    g.click('#more1'); g.click('#fitin'); g.wait_for_selector('#ft_re'); g.click('#ft_re'); g.wait_for_selector('#auto'); assert any(x[0] == 0 and x[2] == '公園旁的庭園' for x in snap())
    assert not errs, errs; b.close(); print('全部通過')
