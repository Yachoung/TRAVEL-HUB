# 旅途中工具：今天頁的天氣、集合、末班車，和翻譯、常用句、查班次、換算、截圖、退稅。python3 tests-ui/tools.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys,datetime,json,base64,re
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));O=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[];asked=[]
SEED="""async(c)=>{TH.sync.run=async()=>{};TH.sync.soon=()=>{};const S=TH.docs.save.bind(TH.docs),jp=c==='日本',t=await S('trip',{name:'四國（示範）',country:c,city:'高松、琴平',start:'2027-04-03',end:'2027-04-06',stage:'plan',plan:{base:{name:'示範飯店',ja:jp?'デモホテル':'',lat:34.3462,lng:134.05}}});
for(const n of ['我','家人A','家人B','家人C'])await S('member',{name:n},{trip:t.id});const X=(o,n,la,ln,x)=>S('stop',{name:n,cat:'景點',day:1,order:o,stay:60,lat:la,lng:ln,...x},{trip:t.id});
await X(1,'栗林公園（東門）',34.3299,134.0458,{cat:'自然・公園',ja:'栗林公園',arrive:'09:30',area:'高松'});await X(2,'金刀比羅宮',34.184,133.8093,{cat:'神社・寺',arrive:'13:00',stay:150,area:'琴平'});await X(3,'琴平烏龍麵',34.187,133.816,{cat:'餐廳',arrive:'17:30',area:'琴平'});
await S('place',{name:'（示範）香川美術館',cat:'美術館・博物館',lat:34.335,lng:134.049});await S('place',{name:'（示範）琴平商店街',cat:'商店街',lat:34.186,lng:133.814});
const real=TH.api;window.trOff=false;TH.api=async(a,x)=>{if(a==='tools.tr'){if(window.trOff)throw new Error('沒有這個功能');return {text:x.tl==='ja'?'これは砂糖控えめですか？':'TR:'+x.text}}if(a==='files.get')throw new Error('x');return {}};
await TH.meta.set('fx',{day:'2027-04-03',r:{TWD:1,JPY:0.205,USD:32,EUR:35}});return t.id}"""
def wx(route):
    asked.append(route.request.url);la=float(re.search(r'latitude=([\d.]+)',route.request.url)[1]);wet=la<34.25
    if 'daily=' in route.request.url:
        D=[f'2027-04-{d:02d}' for d in range(3,18)];return route.fulfill(json={'daily':{'time':D,'weather_code':[61]*15,'temperature_2m_max':[17]*15,'temperature_2m_min':[9]*15}})
    T=[f'2027-04-{d:02d}T{h:02d}:00' for d in range(3,10) for h in range(24)];pr=[80 if wet and 13<=i%24<=16 else 10 for i in range(len(T))]
    route.fulfill(json={'hourly':{'time':T,'temperature_2m':[9+(i%24)/3 for i in range(len(T))],'precipitation_probability':pr,'precipitation':[0]*len(T),'weather_code':[61 if p>50 else 2 for p in pr]}})
with sync_playwright() as p:
    c=p.chromium.launch().new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Tokyo',geolocation={'latitude':34.1862,'longitude':133.8151},permissions=['geolocation']);g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));g.on('dialog',lambda d:d.accept())
    c.route('**/api.open-meteo.com/**',wx);clk=lambda h,m=0,d=3:g.clock.set_fixed_time(datetime.datetime(2027,4,d,h,m,tzinfo=datetime.timezone(datetime.timedelta(hours=9))))
    go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(700));V=lambda:g.inner_text('#view');Z=lambda:g.inner_text('#sheet')
    def shot(n,full=False):
        if O:g.wait_for_timeout(250);g.screenshot(path=f'{O}/{n}.png',full_page=full)
    k=lambda q:(g.click(f'#kb [data-k="{q}"]'),g.wait_for_timeout(350));shut=lambda:(g.evaluate('()=>TH.sheet.close()'),g.wait_for_timeout(100))
    clk(11);g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED,'日本')
    assert not g.evaluate("()=>!!TH.tools||!!window.TH_TOOLS"),'還沒用到就載入了'
    go('#/today/'+T);g.wait_for_selector('.wx');s=g.inner_text('#kw');assert '13 點到 17 點可能下雨' in s and '80%' in s and '高松' in s and '琴平' in s,s
    assert g.locator('.wx>div').count()==12 and sum('hourly' in u for u in asked)==3 and '末班車' not in V(),asked;g.evaluate("()=>document.querySelector('#kt').scrollIntoView({block:'center'})");shot('wx');g.evaluate('()=>scrollTo(0,0)');shot('top')
    g.click('[data-wet]');s=Z();assert '（示範）琴平商店街' in s and '（示範）香川美術館' not in s and '琴平烏龍麵' not in s,s;shot('wet');shut()
    g.click('[data-here]');g.wait_for_timeout(500);assert '你現在的位置' in g.inner_text('#kw')
    # 集合
    g.evaluate("()=>document.querySelector('#kb').scrollIntoView({block:'end'})");shot('kit');k('meet');g.click('#m_ok');assert '集合點' in Z();g.click('#m_s [data-i="1"]');g.fill('#m_t','15:30');g.fill('#m_o','大鳥居下面');shot('meet');g.click('#m_ok');g.wait_for_timeout(700)
    s=Z();assert '傳到 LINE' in s and '15:30' in s;h=g.locator('#sheet a').nth(1).get_attribute('href');assert h.startswith('https://line.me/R/msg/text/?') and '34.184' in h,h;shut();assert '15:30 集合' in g.inner_text('#kt');g.click('[data-k="meet1"]');g.click('button:text-is("改時間或地點")');g.fill('#m_n','琴平站');assert '名稱' in g.inner_text('#m_p');g.click('#m_ok');g.wait_for_timeout(600);shut()
    m=g.evaluate("async t=>(await TH.docs.list('meet',{trip:t})).map(x=>x.data)",T);assert len(m)==1 and m[0]['name']=='琴平站' and m[0]['lat'] is None,m
    # 傳位置
    k('share');g.wait_for_timeout(400);assert '34.1862' in g.locator('#sheet a').first.get_attribute('href');shot('share');shut()
    # 查班次：預設從現在這站到下一站
    k('trains');f=g.input_value('#r_f');t=g.input_value('#r_t');assert (f,t)==('栗林公園','金刀比羅宮'),(f,t);h=g.locator('#r_g a').first.get_attribute('href');assert 'transit.yahoo.co.jp' in h and 'type=1' in h and 'd=03' in h and 'hh=11' in h,h;shot('trains')
    g.click('#r_x');assert g.input_value('#r_f')=='金刀比羅宮';g.click('#r_k [data-v="last"]');assert 'type=2' in g.locator('#r_g a').first.get_attribute('href');g.fill('#r_t','金刀比羅宮');assert '一樣' in g.inner_text('#r_g');shut()
    # 翻譯
    k('translate');g.click('#t_go');g.fill('#t_q','這個有減糖嗎？');g.click('#t_go');g.wait_for_timeout(300);assert '砂糖控えめ' in g.inner_text('#t_r');shot('tr');g.click('#t_b');assert '砂糖控えめ' in g.inner_text('.big');shot('big');g.click('#b_b');g.wait_for_timeout(300);assert '翻過的' in Z()
    g.evaluate('()=>{window.trOff=true}');g.click('#t_d [data-v="ja>zh-TW"]');g.fill('#t_q','お会計');g.click('#t_go');g.wait_for_timeout(300);h=g.locator('#t_r a').get_attribute('href');assert 'translate.google.com' in h and 'sl=ja' in h,h
    c.set_offline(True);g.click('#t_go');g.wait_for_timeout(300);assert '沒有網路' in g.inner_text('#t_r');g.click('#t_p');g.wait_for_timeout(200);assert '4 個人' in Z();shot('ph')
    g.click('#h_k button:text-is("過敏")');g.click('#h_b [data-p="0"]');assert 'エビ' in g.inner_text('.big');g.click('#b_b');g.click('#h_l [data-v="en"]');assert 'shrimp' in g.inner_text('#h_b');c.set_offline(False);shut()
    # 換算
    k('fx');g.fill('#x_n','3000');assert 'NT$615' in g.inner_text('#x_r');g.check('#x_f');assert 'NT$624' in g.inner_text('#x_r');shot('fx');g.click('#x_b [data-v="1"]');g.click('#x_q [data-q="1000"]');assert '4,878 日圓' in g.inner_text('#x_r');g.select_option('#x_c','EUR');assert '28.57 歐元' in g.inner_text('#x_r');shut()
    # 退稅
    k('rules');assert '5,000 日圓' in Z() and '日本觀光廳' in Z() and '半年' not in Z();shot('rules');g.click('#u_k [data-v="home"]');assert '36 瓶' in Z();shut()
    # 截圖
    png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==');F=lambda n:{'name':n,'mimeType':'image/png','buffer':png}
    k('shots');assert '還沒有截圖' in Z();g.set_input_files('#s_u',F('a.png'));g.wait_for_selector('#q_ok');g.click('#q_k [data-v="交通"]');g.fill('#q_n','機場巴士時刻');g.click('#q_ok');g.wait_for_timeout(400);g.set_input_files('#s_u',[F('b.png'),F('c.png')]);g.wait_for_timeout(700)
    assert g.locator('[data-s]').count()==3 and g.locator('.sg img').count()==3;shot('shots');g.click('#s_k [data-v="交通"]');g.wait_for_timeout(400);assert g.locator('[data-s]').count()==1;g.click('[data-s]');g.wait_for_timeout(300);g.click('#q_x');g.wait_for_timeout(500);assert g.locator('[data-s]').count()==2;shut()
    k('gift');g.wait_for_timeout(500);assert '/explore/gift/t/' in g.evaluate('()=>location.hash')
    # 晚上：末班車；半夜 12 點半是隔天，不會亂提醒前一天的
    clk(20,30);go('#/today/'+T);assert '先確認末班車' in g.inner_text('#kt') and '15:30' not in g.inner_text('#kt'),g.inner_text('#kt');shot('last');g.click('[data-k="last"]');g.wait_for_timeout(300);h=g.locator('#r_g a').first.get_attribute('href');assert 'type=2' in h and g.input_value('#r_t')=='デモホテル',h;shut()
    # 給司機看：Uber
    g.click('[data-hotel]');g.wait_for_timeout(400);assert 'm.uber.com' in g.get_attribute('#ub','href');shut()
    clk(0,30,4);go(f'#/today/{T}/2');assert '先確認末班車' in g.inner_text('#kt');g.click('[data-k="last"]');g.wait_for_timeout(300);assert 'd=03' in g.locator('#r_g a').first.get_attribute('href');shut();clk(20,30)
    # 看別天：沒有「接下來」和末班車；出發前一個月不顯示天氣
    go(f'#/today/{T}/2');assert '末班車' not in V() and '接下來' not in V()
    clk(9,0,3);g.evaluate("()=>TH.now=()=>Date.now()");go('#/before/'+T);g.click('[data-do="rules"]');g.wait_for_timeout(400);assert '日本退稅' in Z();shut()
    # 沒網路重開還有上次的天氣
    c.set_offline(True);go(f'#/today/{T}/1');g.wait_for_timeout(300);assert g.locator('.wx>div').count()==12;c.set_offline(False)
    # 別的國家、台灣、只能看的人
    F2=g.evaluate(SEED,'法國');go('#/today/'+F2);k('trains');assert g.locator('#r_k').count()==0 and 'google.com/maps/dir' in g.locator('#r_g a').get_attribute('href');shut();k('phrases');assert g.locator('#h_l').count()==0 and '只有英文' in Z();shut();k('rules');assert '還沒整理' in Z() and '5,000' not in Z();shut();k('translate');assert '中文 → 法文' in Z();shut()
    TW=g.evaluate(SEED,'台灣');go('#/today/'+TW);assert g.locator('#kb [data-k="rules"]').count()==0
    g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/today/'+T);k('shots');assert g.locator('#s_u').count()==0;shut();g.click('[data-k="meet1"]');g.wait_for_timeout(200);assert '帶我去' in Z() and '改時間' not in Z();shut()
    go('#/today/'+T);assert g.evaluate("()=>document.documentElement.scrollWidth")<=391 and not errs,errs;print('旅途中工具 通過')
