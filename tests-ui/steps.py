go('#/today/'+T);over('today');shot('1today')
g.click('[data-open="%s"]'%I['dn']);g.wait_for_timeout(300);over('today-open');shot('1todayopen')
go('#/plan/'+T+'/3');over('plan');shot('2plan')
g.click('[data-route]:nth-child(2)');g.wait_for_timeout(300);g.click('[data-ck]:has-text("現在查")');g.wait_for_timeout(900);print('查完:',g.inner_text('.ck'))
g.click('[data-open="%s"]'%I['ko']);g.wait_for_timeout(300);over('plan-open');shot('2planopen')
go('#/plan/'+T+'/2');shot('2plan2');go('#/plan/'+T+'/0');shot('2wait')
go('#/today/'+T+'/3');g.click('[data-tk]');g.wait_for_timeout(500);over('ticket');shot('3ticket',False)
for h in ['#/trips','#/trips/'+T,'#/me','#/explore','#/plan/'+T+'/wizard','#/budget/'+T]: go(h)
go('#/trips/'+T);shot('4trip')
def stops(): return g.evaluate("t=>TH.docs.list('stop',{trip:t,asc:true}).then(l=>Object.fromEntries(l.map(s=>[s.data.name,s.data])))",T)
# 離線看票
g.evaluate("()=>TH.sync.run()");go('#/today/'+T+'/3',900);print('票券離線狀態:',g.inner_text('#off'))
c.set_offline(True);g.click('[data-tk]');g.wait_for_timeout(500);print('離線票面寬:',g.evaluate("()=>document.querySelector('.tkf img')?.naturalWidth"));shot('3ticket',False);g.click('.sheet-x');c.set_offline(False)
g.click('[data-taxi]');g.wait_for_timeout(200);shot('3taxi',False);g.click('.sheet-x')
# 分開走、加景點、換順序、移天
go('#/plan/'+T+'/2');g.click('#split');g.wait_for_timeout(200);g.click('[data-r="1"]:has-text("太太")');shot('5split',False);g.click('#s_ok');g.wait_for_timeout(400);assert g.locator('[data-route]').count()==2
def openc(n): g.click(f'.sh:has-text("{n}")');g.wait_for_timeout(250)
openc('大阪城');g.select_option('[data-tr]',label='B 路線');g.wait_for_timeout(300);assert '大阪城' not in g.inner_text('.vtl');print('A 路線:',g.locator('.sh b').all_inner_texts())
g.click('[data-route]:nth-child(2)');g.wait_for_timeout(200);print('B 路線:',g.locator('.sh b').all_inner_texts());assert '在這裡會合' in g.inner_text('.vtl')
g.click('#more1');g.click('#add');g.wait_for_timeout(200);shot('5add',False);g.click('.tk:has-text("天王寺動物園")');g.wait_for_timeout(400);s=stops();print('加入:',s['天王寺動物園']['day'],s['天王寺動物園']['stay'],bool(s['天王寺動物園']['track']))
openc('天王寺動物園');g.click('[data-ed]');g.wait_for_timeout(300);i=[x.strip() for x in g.locator('.er b').all_inner_texts()].index('天王寺動物園');g.locator('.grip').nth(i).focus();g.keyboard.press('ArrowUp');g.wait_for_timeout(200);g.click('[data-e=ok]');g.wait_for_selector('.dfb');g.wait_for_timeout(400);g.click('[data-b=x]');print('往前:',g.locator('.sh b').all_inner_texts())
g.select_option('[data-stay]','120');g.wait_for_timeout(250);assert stops()['天王寺動物園']['stayLocked']
g.fill('[data-at]','15:00');g.locator('[data-at]').blur();g.wait_for_timeout(250);assert stops()['天王寺動物園']['arrive']=='15:00'
g.select_option('[data-mv]','4');g.wait_for_timeout(300);s=stops()['天王寺動物園'];assert s['day']==4 and not s['track'] and not s['arrive']
g.click('#split');g.wait_for_timeout(150);g.click('#s_x');g.wait_for_timeout(400);assert g.locator('[data-route]').count()==0 and not stops()['大阪城天守閣']['track']
openc('黑門');g.click('[data-fix]');g.wait_for_timeout(150);g.click('#g_ok');g.wait_for_timeout(300);assert stops()['黑門市場']['geoLevel']=='精準'
# 票券改天提醒
go('#/plan/'+T+'/3');openc('日本環球影城');g.select_option('[data-mv]','4');g.wait_for_timeout(300);go('#/today/'+T+'/4');g.click('[data-tk]');g.wait_for_timeout(200);assert '日期對不上' in g.inner_text('.sheet-card');g.click('#tk_e');g.wait_for_timeout(300);over('ticket-edit');shot('3edit');g.click('#k_ok');g.wait_for_timeout(300)
g.click('.sh');g.wait_for_timeout(200);g.click('[data-rp]');g.wait_for_timeout(200);g.click('.pick2 button');g.click('#r_ok');g.wait_for_timeout(300);assert '已經歇業' in g.inner_text('#view')
r=g.evaluate("()=>TH.sync.run()");print('同步',r)
# 只能看
g.evaluate("()=>TH.settings.set({role:'viewer'})");go('#/plan/'+T+'/3');g.click('.sh');print('只能看的編輯鈕:',g.locator('#view select,#add,#split,[data-tg],#edit,[data-ins]').count());go('#/today/'+T);print(g.locator('[data-addtk]').count())
