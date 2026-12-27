"""AI 模擬操作者：Gemini 只看手機截圖，自己決定按哪裡。
只用假資料和假後端，不連正式後端、NAS、照片。
  GEMINI_API_KEY=... python3 tests-ui/operator/run.py [任務編號…]
  python3 tests-ui/operator/run.py --mock 劇本.json [--strict]   # 不連 Gemini，用寫好的動作測程式本身
結果在 $OP_OUT（預設 /tmp/operator）：report.md、report.html、report.json、截圖。
"""
from playwright.sync_api import sync_playwright
import atexit, base64, datetime, hashlib, html, json, os, re, subprocess, sys, time, urllib.error, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.environ.get('OP_OUT', '/tmp/operator'); U = 'http://127.0.0.1:8765/'; W, H = 390, 844
MAX_STEPS = int(os.environ.get('OP_STEPS', '18')); GAP = float(os.environ.get('OP_GAP', '7'))
MODELS = os.environ.get('OP_MODELS', 'gemini-flash-latest,gemini-3.6-flash,gemini-flash-lite-latest').split(',')
KEY = os.environ.get('GEMINI_API_KEY', '').strip()
ACTS = ('tap', 'type', 'choose', 'scroll_down', 'scroll_up', 'back', 'wait', 'done', 'give_up')

TASKS = [
    {'id': 'leave', 'title': '看明天幾點出門', 'now': (2026, 12, 9, 21, 0),
     'who': '你是 40 歲的太太，第一次打開先生做的旅遊 App。平常只用 LINE 和地圖，不懂程式，沒耐心看長說明。',
     'goal': '現在是 12 月 9 日晚上，你們人在大阪的飯店。找出明天早上幾點要從飯店出發、第一站去哪裡。找到後用 done，answer 寫出時間和地點。'},
    {'id': 'ticket', 'title': '在門口打開門票', 'now': (2026, 12, 10, 8, 20),
     'who': '你是 70 歲的媽媽，眼睛有點老花，不太會用手機，怕按錯。看不懂的圖示你不會去猜。',
     'goal': '現在是 12 月 10 日早上 8 點 20 分，你站在環球影城門口，工作人員要掃你的門票。把門票的條碼打開到可以給人掃的樣子，然後用 done。'},
    {'id': 'split', 'title': '記一筆三人分的晚餐', 'now': (2026, 12, 9, 20, 0),
     'who': '你是 40 歲的先生，會用手機，但第一次用這個 App 記帳。',
     'goal': '剛吃完新世界的串炸晚餐，總共 6000 日圓，是太太付的。我、太太、媽媽三個人一起吃，小明沒有吃，不用分。把這筆帳記進 App 並儲存，確認有記到後用 done。'},
]

RULES = """你在測試一個手機 App 好不好用。你只看得到截圖，像真人一樣一次做一個動作。
身分：{who}
任務：{goal}
規則：
- 忠實扮演這個身分。看不懂、找不到、猶豫，就照實寫在 confusion；順利就留空字串。不要為了配合而說好話。
- 座標用 0～1000：x 從左到右，y 從上到下，指向截圖裡要按的地方中央。
- 只能說截圖裡真的看得到的東西。
- action 只能是：tap（按 x,y）、type（先按 x,y 的輸入框，再把內容換成 text）、choose（系統選單打開時，text 寫選項文字）、scroll_down、scroll_up（x,y 指要捲動的區域）、back（App 沒有返回鈕時才用）、wait、done（完成，answer 寫結果）、give_up（這個身分的人會放棄時用，answer 寫原因）。
- done 或 give_up 時，feedback 列出最多 3 個最卡的地方，每個寫：哪個畫面、為什麼卡、怎麼改。沒有就空陣列。
目前第 {n} 步，最多 {m} 步。
之前做過：
{hist}
{note}
只回 JSON：{{"see":"一句話說你看到什麼","think":"為什麼這樣做","confusion":"","action":"tap","x":500,"y":500,"text":"","answer":"","feedback":[]}}
全部用繁體中文。"""


class Quota(Exception): pass


class Gemini:
    def __init__(self): self.models = list(MODELS); self.last = 0; self.used = {}

    def ask(self, prompt, png):
        body = json.dumps({'contents': [{'role': 'user', 'parts': [{'text': prompt}, {'inlineData': {'mimeType': 'image/png', 'data': base64.b64encode(png).decode()}}]}],
                           'generationConfig': {'responseMimeType': 'application/json'}}).encode()
        bad = 0
        while self.models:
            m = self.models[0]; time.sleep(max(0, GAP - (time.time() - self.last))); self.last = time.time()
            q = urllib.request.Request(f'https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent', body, {'Content-Type': 'application/json', 'x-goog-api-key': KEY})
            try:
                with urllib.request.urlopen(q, timeout=120) as r: j = json.load(r)
                t = ''.join(p.get('text', '') for p in j['candidates'][0]['content']['parts'] if not p.get('thought'))
                a = clean(json.loads(re.sub(r'^```(?:json)?|```$', '', t.strip(), flags=re.M)))
                v = j.get('modelVersion', m); self.used[v] = self.used.get(v, 0) + 1; a['model'] = v; return a
            except urllib.error.HTTPError as e:
                msg = e.read().decode('utf8', 'replace').replace(KEY, '***')
                print(f'{m} HTTP {e.code}: {msg[:300]}', flush=True)
                if e.code in (400, 401, 403) and re.search('API.?key|PERMISSION|UNAUTH', msg, re.I): raise SystemExit('金鑰不能用，請重新設定 GitHub 的 GEMINI_API_KEY')
                daily = e.code == 429 and re.search('PerDay|per day', msg)
                bad += 1
                if e.code in (400, 404) or daily or bad >= 4: self.models.pop(0); bad = 0
                else: time.sleep(20 * bad)
            except (KeyError, IndexError, ValueError, TypeError, OSError) as e:
                print(f'{m} 回答不能用：{type(e).__name__}', flush=True); bad += 1
                if bad >= 4: self.models.pop(0); bad = 0
        raise Quota('免費額度用完，或每個模型都沒有回應')


class Mock:
    used = {'mock': 1}
    def __init__(self, f): self.q = json.load(open(f))
    def ask(self, prompt, png):   # 劇本用 find（選擇器）指位置，這裡換成座標；還沒捲到就先往下捲
        a = dict(self.q[0]) if self.q else {'action': 'give_up', 'answer': '劇本結束'}
        if a.get('find'):
            o = self.page.locator(a['find']).locator('visible=true').first; b = o.bounding_box(); a['x'] = (b['x'] + b['width'] / 2) / W * 1000; a['y'] = (b['y'] + b['height'] / 2) / H * 1000
            if not o.evaluate('e=>{const r=e.getBoundingClientRect(),h=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!h&&(e.contains(h)||h.contains(e))}'): return clean({'action': 'scroll_down', 'x': 500, 'y': 500, 'think': '還沒看到，往下找'})
        self.q[:1] = []
        return clean(a)


def clean(a):
    if isinstance(a, list): a = a[0]
    if a.get('action') not in ACTS: raise ValueError('action')
    for k in ('x', 'y'): a[k] = min(1000.0, max(0.0, float(a.get(k) or 0)))
    for k in ('see', 'think', 'confusion', 'text', 'answer'): a[k] = str(a.get(k) or '')
    f = a.get('feedback') or []
    a['feedback'] = [x if isinstance(x, str) else '；'.join(str(v) for v in x.values()) if isinstance(x, dict) else str(x) for x in (f if isinstance(f, list) else [f])][:3]
    return a


def net(r):   # 只准連本機
    u = r.request.url
    if u.startswith((U, 'data:', 'blob:')): return r.continue_()
    if 'api.open-meteo.com' in u:
        d = [f'2026-12-{i:02d}' for i in range(8, 23)]
        return r.fulfill(json={'daily': {'time': d, 'weather_code': [2] * 15, 'temperature_2m_max': [12] * 15, 'temperature_2m_min': [5] * 15}})
    if 'open.er-api.com' in u: return r.fulfill(json={'rates': {'TWD': 1, 'JPY': 4.76, 'USD': 0.031}})
    return r.abort()


SELECT_AT = "([x,y])=>{const e=document.elementFromPoint(x,y),l=e&&e.closest('label'),s=e&&(e.closest('select')||(l&&l.querySelector('select')));if(!s)return null;window.__sel=s;return [...s.options].map(o=>o.text.trim())}"
CHOOSE = "t=>{const s=window.__sel,o=s&&([...s.options].find(o=>o.text.trim()===t.trim())||[...s.options].find(o=>t.trim()&&o.text.includes(t.trim())));if(!o)return false;s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return true}"
FOCUS = "([x,y])=>{const e=document.elementFromPoint(x,y),l=e&&e.closest('label');const i=e&&(e.closest('input,textarea')||(l&&l.querySelector('input,textarea')));if(!i||/checkbox|radio|file|button/.test(i.type))return null;i.focus();return i.type||'text'}"


def verify(g, t, I, end):
    """不聽 AI 說有沒有完成，自己對答案。回 (是否完成, 說明)"""
    if t['id'] == 'leave':
        b = g.inner_text('body') if end else ''
        times = I['truth']
        a = end['answer'].replace('：', ':') if end else ''
        def at(h, m): return re.search(rf'(?<!\d)0?{h}(:{m:02d}|\s*點\s*{m:02d}\s*分)', a)
        ok = bool(end and end['action'] == 'done' and '環球' in a and any(at(int(x[:2]), int(x[3:])) for x in times))
        return ok, f'App 顯示的出發時間：{"、".join(times) or "找不到"}；它回答：{a or "沒有"}'
    if t['id'] == 'ticket':
        n = g.evaluate("()=>[...document.querySelectorAll('img')].filter(i=>{const r=i.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;if(!(i.naturalWidth===600&&i.naturalHeight===700&&r.width>=200&&r.top>-40&&r.bottom<innerHeight+40))return false;const e=document.elementFromPoint(x,y);return e===i||i.contains(e)||(e&&e.contains(i))}).length")
        return n > 0, '門票圖有完整顯示在畫面上' if n else '結束時畫面上沒有完整的門票圖'
    e = g.evaluate("async t=>(await TH.docs.list('expense',{trip:t})).filter(e=>e.data.status==='paid').map(e=>e.data)", I['t']); P = I['P']
    if not e: return False, '沒有存到任何一筆帳'
    d = e[-1]; bad = []
    if len(e) > 1: bad.append(f'重複記了 {len(e)} 筆')
    if float(d.get('amt') or 0) != 6000 or d.get('cur') != 'JPY': bad.append(f"金額是 {d.get('amt')} {d.get('cur')}")
    if d.get('payer') != P['太太']: bad.append('付錢的人不是太太')
    if set(d.get('parts') or []) != {P['我'], P['太太'], P['媽媽']}: bad.append('分帳的人不對')
    return not bad, '；'.join(bad) or '金額、付錢的人、分帳的人都正確'


def run(br, ai, t):
    d = os.path.join(OUT, t['id']); os.makedirs(d, exist_ok=True)
    sv = subprocess.Popen(['node', 'backend/tests/server.js'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); atexit.register(sv.kill); time.sleep(1)
    c = br.new_context(viewport={'width': W, 'height': H}, device_scale_factor=2, has_touch=True, is_mobile=True, service_workers='block', locale='zh-TW', timezone_id='Asia/Taipei')
    g = c.new_page(); g.set_default_timeout(8000); g.route('**/*', net); errs, said = [], []
    g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('dialog', lambda x: (said.append(x.message), x.accept()))
    y, mo, da, hh, mi = t['now']; g.clock.install(time=datetime.datetime(y, mo, da, hh - 8, mi, tzinfo=datetime.timezone.utc) if hh >= 8 else None)
    g.goto(U); g.evaluate("()=>TH.settings.set({backendUrl:location.origin+'/exec',token:'OWN',myName:'我'})"); g.reload(); g.wait_for_timeout(400)
    I = g.evaluate(open(os.path.join(HERE, 'seed.js')).read()); g.evaluate('()=>TH.sync.run()'); I['truth'] = []
    if t['id'] == 'leave':   # 標準答案：直接打開明天那一頁讀
        g.evaluate('h=>TH.go(h)', f"#/today/{I['t']}/3"); g.wait_for_timeout(900)
        x = g.inner_text('#view'); I['truth'] = sorted({a or b for a, b in re.findall(r'(\d\d:\d\d)\s*出[發門]|出[發門]\s*(\d\d:\d\d)', x)})
        open(os.path.join(d, 'truth.txt'), 'w').write(x)
    c.clear_cookies(); g.goto(U); g.evaluate("()=>{location.hash='#/'}"); g.reload(); g.wait_for_timeout(1200)
    steps, note, end, stop = [], '', None, ''; ai.page = g
    for n in range(1, MAX_STEPS + 1):
        png = g.screenshot(animations='disabled'); fn = f'{n:02d}.png'; open(os.path.join(d, fn), 'wb').write(png)
        hist = '\n'.join(f"{s['n']}. {s['action']} {s['text']}（{s['think']}）→ {s['result']}" for s in steps) or '（剛打開 App）'
        try: a = ai.ask(RULES.format(who=t['who'], goal=t['goal'], n=n, m=MAX_STEPS, hist=hist, note=note), png)
        except Quota as e: stop = str(e); break
        a.update(n=n, img=fn, result=''); steps.append(a); note = ''; k = a['action']; x, y = a['x'] * W / 1000, a['y'] * H / 1000
        print(f"[{t['id']}] {n} {k} ({x:.0f},{y:.0f}) {a['text']}｜{a['think']}｜{a['confusion']}", flush=True)
        if k in ('done', 'give_up'): end = a; break
        before = hashlib.md5(png).digest(); said.clear()
        try:
            if k == 'tap':
                o = g.evaluate(SELECT_AT, [x, y])
                if o: note = '系統選單打開了，選項：' + '、'.join(o) + '。用 choose 選一個。'; a['result'] = '打開選單'
                else: g.touchscreen.tap(x, y)
            elif k == 'choose':
                a['result'] = '選好了' if g.evaluate(CHOOSE, a['text']) else '沒有這個選項'; note = '' if a['result'] == '選好了' else '剛才的選單沒有這個選項，或選單沒有打開。'
            elif k == 'type':
                ty = g.evaluate(FOCUS, [x, y])
                if not ty: note = '那裡不是輸入框，沒有打進去。'; a['result'] = '不是輸入框'
                elif ty in ('date', 'time', 'number', 'month', 'datetime-local'): g.locator(':focus').fill(a['text'])
                else: g.keyboard.press('Control+A'); g.keyboard.type(a['text'])
            elif k in ('scroll_down', 'scroll_up'): g.mouse.move(x or W / 2, y or H / 2); g.mouse.wheel(0, 520 if k == 'scroll_down' else -520)
            elif k == 'back': g.go_back()
        except Exception as e: a['result'] = '做不到：' + type(e).__name__; note = '剛才的動作沒有成功。'
        g.wait_for_timeout(1500 if k != 'wait' else 3000)
        if said: note += ' 跳出訊息「' + '；'.join(said) + '」，已按確定。'; a['result'] += ' 跳出訊息：' + '；'.join(said)
        if not a['result']:
            same = hashlib.md5(g.screenshot(animations='disabled')).digest() == before
            a['result'] = '畫面沒有變化' if same else '畫面有變化'
            if same and k != 'wait': note += ' 剛才的動作之後，畫面沒有變化。'
        a['result'] = a['result'].strip()
    ok, why = verify(g, t, I, end); g.screenshot(path=os.path.join(d, 'end.png'))
    c.close(); sv.kill(); sv.wait()
    return {'id': t['id'], 'title': t['title'], 'who': t['who'], 'ok': ok, 'why': why, 'stop': stop, 'end': end and end['action'], 'steps': steps, 'errors': errs}


def report(R, ai):
    json.dump({'at': time.strftime('%Y-%m-%d %H:%M'), 'models': ai.used, 'tasks': R}, open(OUT + '/report.json', 'w'), ensure_ascii=False, indent=1)
    E = html.escape; md = ['# AI 模擬操作報告', '', '模型：' + '、'.join(f'{k} {v} 次' for k, v in ai.used.items()), '']
    h = ['<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>AI 模擬操作報告</title><style>body{font:16px/1.6 system-ui;margin:0 auto;padding:16px;max-width:900px}.s{display:flex;gap:14px;margin:18px 0}.p{position:relative;flex:0 0 160px;width:160px}.p img{width:160px;border:1px solid #bbb;border-radius:10px;display:block}.p i{position:absolute;width:18px;height:18px;margin:-9px;border-radius:50%;border:3px solid #e11;background:#e113}.c{color:#a33;font-weight:600}</style><h1>AI 模擬操作報告</h1>']
    for r in R:
        st = '沒跑完（' + r['stop'] + '）' if r['stop'] else '完成' if r['ok'] else '自己放棄' if r['end'] == 'give_up' else '以為完成，其實沒有' if r['end'] == 'done' else '步數用完'
        md += [f"## {r['title']}：{st}，{len(r['steps'])} 步", r['why'], '']; h.append(f"<h2>{E(r['title'])}：{E(st)}，{len(r['steps'])} 步</h2><p>{E(r['who'])}<br>{E(r['why'])}</p>")
        for s in r['steps']:
            md.append(f"{s['n']}. `{s['action']}` {s['text']} {s['think']} → {s['result']}" + (f"　**困惑：{s['confusion']}**" if s['confusion'] else ''))
            dot = f"<i style=\"left:{s['x']/10}%;top:{s['y']/10}%\"></i>" if s['action'] in ('tap', 'type') else ''
            h.append(f"<div class=s><div class=p><img loading=lazy alt='第 {s['n']} 步畫面' src='{r['id']}/{s['img']}'>{dot}</div><div><b>{s['n']}. {E(s['action'])} {E(s['text'])}</b><br>{E(s['see'])}<br>{E(s['think'])}<br>→ {E(s['result'])}<div class=c>{E(s['confusion'])}</div>{E(s['answer'])}</div></div>")
        f = r['steps'][-1]['feedback'] if r['steps'] else []
        md += ['', '它的建議：'] + ['- ' + x for x in f or ['沒有']] + ['']; h.append('<h3>它的建議</h3><ul>' + ''.join(f'<li>{E(x)}</li>' for x in f or ['沒有']) + '</ul>')
        if r['errors']: md += ['程式錯誤：' + '；'.join(r['errors']), '']
    open(OUT + '/report.md', 'w').write('\n'.join(md)); open(OUT + '/report.html', 'w').write(''.join(h)); print('\n'.join(md))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); av = sys.argv[1:]; strict = '--strict' in av; av = [x for x in av if x != '--strict']
    if av[:1] == ['--mock']: ai = Mock(av[1]); av = av[2:]
    elif KEY: ai = Gemini()
    else: raise SystemExit('還沒設定 GEMINI_API_KEY')
    R = []
    with sync_playwright() as p:
        br = p.chromium.launch()
        for t in TASKS:
            if av and t['id'] not in av: continue
            R.append(run(br, ai, t)); report(R, ai)
            if R[-1]['stop']: break
        br.close()
    if strict and not all(r['ok'] and not r['errors'] for r in R): raise SystemExit('有任務沒過')
