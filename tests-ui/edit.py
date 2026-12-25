# 調整一天的行程：拖曳、插入、刪除、上一步下一步、前後差別、復原：python3 tests-ui/edit.py [截圖資料夾]
from playwright.sync_api import sync_playwright
import subprocess,time,os,atexit,sys
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)));OUT=sys.argv[1] if len(sys.argv)>1 else None
sv=subprocess.Popen(['node','backend/tests/server.js'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,cwd=R);atexit.register(sv.kill);time.sleep(1);errs=[]
SEED="""async()=>{const S=TH.docs.save.bind(TH.docs);await TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN'});const b=await S('trip',{name:'札幌',country:'日本',city:'札幌',start:'2028-01-04',end:'2028-01-06',stage:'plan',plan:{areas:['札幌'],base:{name:'飯店',lat:43.0561,lng:141.3500}}});
const X=(day,order,name,cat,lat,lng,x)=>S('stop',{day,order,name,cat,stay:60,lat,lng,geoLevel:'精準',...x},{trip:b.id});await X(1,1,'北海道神宮','寺社',43.0542,141.3077,{arrive:'09:30'});await X(1,2,'大通公園','公園・庭園',43.0597,141.3464,{arrive:'11:15'});await X(1,3,'午餐 湯咖哩','餐廳',43.0570,141.3530,{arrive:'12:30'});await X(1,4,'大倉山跳台','景點・設施',43.0507,141.2863,{arrive:'14:30',move:{mode:'地下鐵＋巴士',min:45,note:'13:40 圓山公園轉巴士',steps:900}});await X(1,5,'晚餐 成吉思汗','餐廳',43.0545,141.3530,{arrive:'18:00',needBook:true});
await X(2,1,'鐘樓','寺社',43.0626,141.3537);await X(0,1,'札幌電視塔','景點・設施',43.0611,141.3564);await S('place',{name:'北海道立近代美術館',type:'景點',city:'札幌市',tags:[],lat:43.0603,lng:141.3304,status:'已確認',costs:[{label:'門票',amt:510,cur:'JPY',per:'person'}]});await S('place',{name:'遠的美術館',type:'景點',city:'旭川市',tags:[],lat:43.77,lng:142.36,status:'已確認'});
const real=TH.api;TH.api=async(a,x)=>{if(a==='places.search')return {cands:[{gid:'G1',gname:x.q+' 本店',gtype:'甜點店',kind:'咖啡甜點',addr:'札幌市中央區',lat:43.0580,lng:141.3480,status:'OPERATIONAL',city:'札幌市',country:'日本'}]};if(a==='places.areas')return {areas:[{area:'札幌',total:1}]};if(a==='places.list')return {places:[{id:'Q9',name:'札幌市資料館',cat:'博物館・美術館',adm:'中央區',area:'札幌',lat:43.0596,lng:141.3387,pop:9,status:'未看'}]};if(/^places/.test(a))return {guides:{},places:[]};return real(a,x)};return b.id}"""
with sync_playwright() as p:
    br=p.chromium.launch();c=br.new_context(viewport={'width':390,'height':844},device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');g=c.new_page();g.set_default_timeout(6000);g.on('pageerror',lambda e:errs.append(str(e)));dl=[];g.on('dialog',lambda d:(dl.append(d.message),d.accept()))
    c.route('**/tiles.openfreemap.org/**',lambda r:r.abort());pic=lambda n:OUT and g.screenshot(path=OUT+'/'+n+'.png')
    g.goto('http://127.0.0.1:8765/');T=g.evaluate(SEED);go=lambda h:(g.evaluate("h=>TH.go(h)",h),g.wait_for_timeout(900))
    ST="async([T,d])=>(await TH.docs.list('stop',{trip:T})).filter(s=>s.data.day===d).sort((a,b)=>a.data.order-b.data.order).map(s=>[s.data.name,s.data.arrive||'',!!s.data.move,s.data.order])";st=lambda d:g.evaluate(ST,[T,d]);rows=lambda:g.locator('.er b').all_inner_texts();foot=lambda:g.inner_text('.edf').replace('\n',' ')
    go('#/plan/'+T+'/1');b0=st(1);pic('e0-day');assert g.locator('[data-ins]').count()==6;g.click('#edit');g.wait_for_timeout(300);pic('e1-edit');assert '還沒有修改' in g.inner_text('.ehs') and g.is_disabled('[data-e=ok]')
    def drag(i,j,shot=None):
        a=g.locator('.grip').nth(i).bounding_box();x,y=a['x']+20,a['y']+24;g.mouse.move(x,y);g.mouse.down();g.wait_for_timeout(80);h=g.locator('.er').nth(i).bounding_box()['height']+8;n=j-i
        for k in range(1,11): g.mouse.move(x,y+n*h*1.02*k/10);g.wait_for_timeout(16)
        g.wait_for_timeout(220)
        if shot: pic(shot)
        g.mouse.up();g.wait_for_timeout(250)
    # 大倉山搬到神宮後面（兩個都在西邊）：路上時間變少；晚餐訂位不動；原本巴士班次提醒重查
    drag(3,1,'e2-drag');assert rows()==['北海道神宮','大倉山跳台','大通公園','午餐 湯咖哩','晚餐 成吉思汗'],rows();t=g.inner_text('.edl');assert '班次要重查' in t and '圓山公園轉巴士' in t;f1=foot();assert '−' in f1 and '跟原本比' in f1,f1;pic('e3-after')
    assert g.locator('.er time').nth(4).inner_text()=='18:00' and g.locator('.er time').first.inner_text()=='09:30'
    # 插入：收藏依順路排、可搜尋；Google 搜尋新增並存收藏
    g.locator('[data-in]').nth(2).click();g.wait_for_timeout(700);t=g.inner_text('#pk');pic('e4-near');g.click('#pk_fl');g.wait_for_timeout(300);g.locator('#flt button',has_text='文化建築').first.click();g.wait_for_timeout(200);g.locator('#flt .vbtn.main').click();g.wait_for_timeout(700);f=g.inner_text('#pk');assert '篩選1' in f.replace('\n','') and '資料館' in f and g.locator('[data-t=near][aria-pressed=true]').count()==1,f;g.evaluate("()=>0");g.click('#pk_fl');g.wait_for_timeout(300);g.get_by_text('清除篩選').click();g.wait_for_timeout(200);(g.locator('#flt .vbtn.main').click() if g.locator('#flt').count() else 0);g.wait_for_timeout(700);assert '遠的美術館' not in t and '離大倉山跳台' in t and '離大通公園' in t and all(x in t for x in ('資料館','近代美術館','電視塔','，收藏','，待排','，景點庫')),t;g.click('[data-t=fav]');g.wait_for_timeout(200);t=g.inner_text('#pk_l');assert t.index('近代美術館')<t.index('遠的美術館') and '建議 90 分' in t and ('順路' in t or '路上多' in t),t;pic('e4-pick')
    g.click('[data-t=lib]');g.wait_for_timeout(600);assert '札幌市資料館' in g.inner_text('#pk_l');g.click('[data-t=fav]');g.locator('[data-p]').first.click();g.wait_for_timeout(400);assert rows()[2]=='北海道立近代美術館' and '第 2 步，共 2 步' in g.inner_text('.ehs');pic('e5-inserted')
    g.locator('[data-in]').nth(5).click();g.wait_for_timeout(500);g.click('#pk [data-t=g]');g.fill('#pk_q','六花亭');g.click('#pk_f button');g.wait_for_timeout(500);pic('e6-google');g.locator('[data-g]').first.click();g.wait_for_timeout(500);assert '六花亭 本店' in rows() and '午餐變成' in g.inner_text('.edf');assert g.evaluate("async()=>(await TH.docs.list('place')).some(p=>p.data.gid==='G1')")
    # 刪除、放回待排；上一步、下一步
    i=rows().index('大通公園');g.locator('[data-rm]').nth(i).click();g.wait_for_timeout(150);pic('e7-remove');g.click('[data-q=wait]');g.wait_for_timeout(200);assert '大通公園' not in rows() and '放回待排' in g.inner_text('.edl');n=rows()
    g.click('[data-e=back]');g.wait_for_timeout(150);assert '大通公園' in rows();g.click('[data-e=back]');g.wait_for_timeout(150);assert '六花亭 本店' not in rows();g.click('[data-e=fwd]');g.click('[data-e=fwd]');g.wait_for_timeout(150);assert rows()==n and g.is_disabled('[data-e=fwd]')
    # 完整比較：退回原本，再上一步拿回來
    g.click('[data-e=cmp]');g.wait_for_timeout(300);t=g.inner_text('#sheet');assert '交通費（估）' in t and '全天時間' in t and '結束時間' in t and '門票、餐費' in t and '採用新的' in t,t;pic('e8-compare');g.click('#cm_no');g.wait_for_timeout(300);assert rows()==[x[0] for x in b0];g.click('[data-e=back]');g.wait_for_timeout(200);assert rows()==n
    assert st(1)==b0,'還沒儲存就改到資料'
    g.click('[data-e=ok]');g.wait_for_selector('.dfb');g.wait_for_timeout(500);s=st(1);assert [x[0] for x in s]==n and [x[3] for x in s]==list(range(1,len(s)+1)),s;assert s[-1][1]=='18:00' and not s[1][2],s;assert '大通公園' in [x[0] for x in st(0)];assert '交通' in g.inner_text('.dfb');g.wait_for_timeout(3000);pic('e9-saved');g.click('[data-b=all]');g.wait_for_timeout(300);assert '前後差別' in g.inner_text('#sheet');g.click('.sheet-x')
    # 再進去：重新開始；從行程頁直接插入
    g.locator('[data-ins]').nth(1).click();g.wait_for_timeout(500);assert g.locator('#pk').is_visible() and '還沒有修改' in g.inner_text('.ehs');g.click('.sheet-x');g.click('[data-e=no]');g.wait_for_timeout(200);assert g.locator('.edp').count()==0
    # 復原整次修改
    g.locator('[data-open]').first.click();g.wait_for_timeout(300);w=g.locator('[data-stay]').first;w.select_option('120');g.wait_for_selector('.dfb');g.wait_for_timeout(400);assert '停留時間改好了' in g.inner_text('.dfb');g.click('[data-b=undo]');g.wait_for_timeout(900);assert g.evaluate("async T=>(await TH.docs.list('stop',{trip:T})).find(s=>s.data.name==='北海道神宮').data.stay",T)==60
    # 手機手指拖曳（真的觸控事件，不是滑鼠）
    c2=br.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,device_scale_factor=2,service_workers='block',locale='zh-TW',timezone_id='Asia/Taipei');c2.route('**/tiles.openfreemap.org/**',lambda r:r.abort());h=c2.new_page();h.on('pageerror',lambda e:errs.append(str(e)));h.goto('http://127.0.0.1:8765/');T2=h.evaluate(SEED);h.evaluate("h=>TH.go(h)",'#/plan/'+T2+'/1');h.wait_for_timeout(900);h.tap('#edit');h.wait_for_timeout(300);cd=c2.new_cdp_session(h);a=h.locator('.grip').nth(0).bounding_box();x,y=a['x']+20,a['y']+24;tp=lambda t,yy:cd.send('Input.dispatchTouchEvent',{'type':t,'touchPoints':[] if t=='touchEnd' else [{'x':x,'y':yy}]})
    tp('touchStart',y);[(tp('touchMove',y+k*9),h.wait_for_timeout(16)) for k in range(1,11)];h.wait_for_timeout(200);tp('touchEnd',0);h.wait_for_timeout(300);assert h.locator('.er b').all_inner_texts()[:2]==['大通公園','北海道神宮'],h.locator('.er b').all_inner_texts();c2.close()
    # 空白的那天也能加；只能看的人沒有按鈕
    go('#/plan/'+T+'/2');g.click('#edit');g.wait_for_timeout(300);g.click('[data-e=no]');g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/plan/'+T+'/1');assert g.locator('#edit').count()==0 and g.locator('[data-ins]').count()==0
    assert g.evaluate("document.documentElement.scrollWidth<=innerWidth");assert not errs,errs;print('調整行程通過')
