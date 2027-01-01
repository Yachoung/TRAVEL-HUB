/* 旅途中工具的純算法和資料（node 可測）。畫面在 js/modules/tools.js；兩個檔都是用到才載入，不併進 boot。
 * 會變的規定（退稅、行李、帶回台灣）每段都要有來源網址和查證日；超過半年畫面會提醒重查，沒整理的國家不猜。 */
(function (root) {
  'use strict';
  const enc = encodeURIComponent;
  /* 國家 → [語言代碼, 中文名稱]。沒列到的用英文 */
  const LANG = [[/日本/, 'ja', '日文'], [/韓國/, 'ko', '韓文'], [/泰國/, 'th', '泰文'], [/越南/, 'vi', '越南文'], [/法國/, 'fr', '法文'], [/德國|奧地利|瑞士/, 'de', '德文'], [/義大利/, 'it', '義大利文'], [/西班牙/, 'es', '西班牙文'], [/荷蘭/, 'nl', '荷蘭文'], [/捷克/, 'cs', '捷克文'], [/匈牙利/, 'hu', '匈牙利文']];
  /** 一趟旅程會用到的語言：[['ja','日文'],['en','英文']]，多國就多列 */
  const langs = (country) => LANG.filter((x) => x[0].test(country || '')).map((x) => [x[1], x[2]]).concat([['en', '英文']]);

  /* ---------- 常用句：[中文, 日文, 英文]。{n}＝人數 ---------- */
  const PH = [
    ['用餐', [['我們 {n} 個人，有位子嗎？', '{n}人ですが、席はありますか？', 'Do you have a table for {n}?'], ['要等多久？', 'どのくらい待ちますか？', 'How long is the wait?'], ['有中文或英文菜單嗎？', '中国語か英語のメニューはありますか？', 'Do you have a Chinese or English menu?'], ['推薦什麼？', 'おすすめは何ですか？', 'What do you recommend?'], ['我要這個（指著菜單）', 'これをください。', 'I would like this, please.'], ['請給我水', 'お水をください。', 'Water, please.'], ['請給我小盤子', '取り皿をください。', 'Could we have some small plates?'], ['不要芥末', 'わさび抜きでお願いします。', 'No wasabi, please.'], ['請不要做辣的', '辛くしないでください。', 'Not spicy, please.'], ['可以外帶嗎？', '持ち帰りできますか？', 'Can I take this to go?'], ['請幫我結帳', 'お会計お願いします。', 'Check, please.'], ['可以分開付嗎？', '別々に払えますか？', 'Can we pay separately?']]],
    ['過敏', [['我對蝦子過敏', 'エビアレルギーがあります。', 'I am allergic to shrimp.'], ['我對螃蟹過敏', 'カニアレルギーがあります。', 'I am allergic to crab.'], ['我對花生過敏', 'ピーナッツアレルギーがあります。', 'I am allergic to peanuts.'], ['我對堅果過敏', 'ナッツアレルギーがあります。', 'I am allergic to nuts.'], ['我對蛋過敏', '卵アレルギーがあります。', 'I am allergic to eggs.'], ['我對牛奶過敏', '牛乳アレルギーがあります。', 'I am allergic to milk.'], ['我對小麥過敏', '小麦アレルギーがあります。', 'I am allergic to wheat.'], ['我對蕎麥過敏', 'そばアレルギーがあります。', 'I am allergic to buckwheat.'], ['這道菜有放嗎？', 'この料理に入っていますか？', 'Is it in this dish?']]],
    ['購物', [['我想找這個（給看照片）', 'これを探しています。', 'I am looking for this.'], ['這個多少錢？', 'これはいくらですか？', 'How much is this?'], ['有其他顏色或尺寸嗎？', '色違いやサイズ違いはありますか？', 'Do you have this in another color or size?'], ['可以試穿嗎？', '試着してもいいですか？', 'Can I try this on?'], ['我要辦退稅，護照在這裡', '免税でお願いします。パスポートはこちらです。', 'Tax-free, please. Here is my passport.'], ['可以刷卡嗎？', 'カードで払えますか？', 'Can I pay by card?'], ['請幫我分開包裝', '別々に包んでください。', 'Please wrap them separately.'], ['不用袋子', '袋はいりません。', 'No bag, please.']]],
    ['藥妝', [['有這個藥嗎？（給看照片）', 'この薬はありますか？', 'Do you have this medicine?'], ['頭痛藥在哪裡？', '頭痛薬はどこですか？', 'Where is the headache medicine?'], ['小孩可以吃嗎？', '子供も飲めますか？', 'Is this OK for children?'], ['一天吃幾次？', '1日何回飲みますか？', 'How many times a day?']]],
    ['交通', [['這班車有到這裡嗎？（給看站名）', 'この電車はここに行きますか？', 'Does this train go here?'], ['要在哪裡換車？', 'どこで乗り換えますか？', 'Where do I transfer?'], ['車站在哪裡？', '駅はどこですか？', 'Where is the station?'], ['哪裡可以加值 IC 卡？', 'ICカードのチャージはどこでできますか？', 'Where can I top up my IC card?'], ['我搭錯車了', '電車を間違えました。', 'I took the wrong train.'], ['請到這個地址（給看地址）', 'この住所までお願いします。', 'Please take me to this address.'], ['請在這裡停車', 'ここで止めてください。', 'Please stop here.']]],
    ['飯店', [['我要辦入住，名字是…', 'チェックインをお願いします。名前は…', 'I would like to check in. My name is…'], ['可以先寄放行李嗎？', '荷物を預かってもらえますか？', 'Can you keep our luggage?'], ['Wi-Fi 密碼是多少？', 'Wi-Fiのパスワードは何ですか？', 'What is the Wi-Fi password?'], ['房間的冷暖氣不會動', '部屋のエアコンが動きません。', 'The air conditioner in our room is not working.']]],
    ['緊急', [['請幫幫我', '助けてください。', 'Please help me.'], ['請叫救護車', '救急車を呼んでください。', 'Please call an ambulance.'], ['附近有醫院嗎？', '近くに病院はありますか？', 'Is there a hospital nearby?'], ['我身體不舒服', '気分が悪いです。', 'I feel sick.'], ['我迷路了', '道に迷いました。', 'I am lost.'], ['我的錢包不見了', '財布をなくしました。', 'I lost my wallet.'], ['我的手機不見了', 'スマホをなくしました。', 'I lost my phone.'], ['廁所在哪裡？', 'トイレはどこですか？', 'Where is the restroom?'], ['我不會說當地的話', '日本語が話せません。', 'I do not speak the local language.']]],
  ];
  /** 填人數。日文一人、兩人用「1人」「2人」寫法即可；人數不明用 2 */
  const phrases = (n) => PH.map(([k, L]) => [k, L.map((p) => p.map((s) => s.replace(/\{n\}/g, String(n > 0 ? n : 2))))]);

  /* ---------- 規定 ---------- */
  const RULES = [
    { key: 'tax', re: /日本/, title: '日本退稅', checkedAt: '2026-12-29', L: [
      '先付含稅的價錢，出國時海關確認過才退稅（2026 年 11 月 1 日起）', '同一家店、同一天，未稅滿 5,000 日圓才能辦。結帳時出示護照', '買的那天起 90 天內要帶出日本', '到機場先辦退稅確認，再託運行李。買的東西要全部帶在身上',
      '在機器掃護照：綠色就完成，紅色要拿東西給海關看', '同一張收據少一樣，整張都不能退', '吃的、化妝品不再封袋，但在日本用掉就不能退。用掉了要先跟海關說', '退到信用卡或其他方式，每家店不同，結帳時問清楚'],
      src: [['日本觀光廳', 'https://www.mlit.go.jp/kankocho/tax-free/page01_000001_00021.html'], ['日本海關', 'https://www.customs.go.jp/kaigairyoko/taxrefund/jpn.htm']] },
    { key: 'bag', re: /./, title: '上飛機的行李', checkedAt: '2026-12-29', L: [
      '行動電源只能隨身帶，不能託運。每人最多 2 個，每個不超過 100Wh', '飛機上不能用行動電源充電，也不能幫它充電', '隨身的液體每瓶不超過 100 毫升，全部裝進一個 1 公升的透明夾鏈袋。看的是瓶身標示，不是剩多少', '布丁、果醬、羊羹、乳霜也可能算液體，放託運比較安全', '重量和件數每家航空公司不同，看機票上的規定'],
      src: [['中央社：行動電源規定', 'https://www.cna.com.tw/news/ahel/202612250069.aspx'], ['桃園機場液體規定（TVBS 整理）', 'https://health.tvbs.com.tw/life/363278']] },
    { key: 'home', re: /./, title: '帶回台灣', checkedAt: '2026-12-29', L: [
      '肉類不能帶：肉乾、火腿、香腸、含肉的三明治和飯糰，真空包裝也不行。最高罰 100 萬元', '新鮮水果、蔬菜、種子，還有溏心蛋和溫泉蛋也不能帶', '泡麵可以帶，但附整塊肉或火腿腸的不行。不確定就在領行李時問檢疫櫃台，主動問不會罰', '成藥每種最多 12 瓶（盒），全部最多 36 瓶（盒），只能自己用',
      '膠囊、錠狀保健食品也是每種 12、全部 36', '其他食品總重 6 公斤以內、價值 1,000 美元以內'],
      src: [['食藥署', 'https://www.fda.gov.tw/tc/newsContent.aspx?cid=4&id=t623657'], ['農業部', 'https://www.moa.gov.tw/ws.php?id=2515537'], ['防檢署說明（TVBS 整理）', 'https://supertaste.tvbs.com.tw/hot/355464']] },
  ];
  /** 這趟看得到哪些規定。台灣國內旅行沒有；退稅只有整理過的國家才列 */
  const abroad = (country) => { const s = String(country || '').split(/[、,，\/\s]+/).filter(Boolean); return !s.length || s.some((x) => !/台灣|臺灣/.test(x)); };
  const rules = (country) => (abroad(country) ? RULES.filter((r) => r.re.test(country || '國外')) : []);
  const stale = (r, today) => (Date.parse(today) - Date.parse(r.checkedAt)) / 864e5 > 183;

  /* ---------- 查班次 ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const plus = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  /** 站名給日本網站查：拿掉括號和前後空白 */
  const clean = (s) => String(s || '').replace(/[（(].*?[)）]/g, '').trim();
  /** Yahoo!路線情報（日本，有月台）。kind：dep 出發、arr 抵達、last 末班車。2026-12-29 實際打開確認 type=2 是末班車 */
  function yahoo(from, to, date, hm, kind, noBus) {
    const t = /^(\d{1,2}):(\d{2})$/.exec(hm || '') || [0, '9', '00']; let h = +t[1], d = date;
    if (kind === 'last' && h < 4) d = plus(date, -1);   // 過了半夜還在找末班車，算前一天的
    const [y, m, dd] = d.split('-');
    return 'https://transit.yahoo.co.jp/search/result?from=' + enc(from) + '&to=' + enc(to) + '&y=' + y + '&m=' + m + '&d=' + dd + '&hh=' + pad(h) + '&m1=' + t[2][0] + '&m2=' + t[2][1] + '&type=' + ({ arr: 4, last: 2 }[kind] || 1) + '&ticket=ic' + (noBus ? '&hb=0&lb=0' : '');   // hb 高速巴士、lb 路線巴士（2027-01-02 實際打開確認）
  }
  const pt = (x) => (typeof x === 'string' ? x : x && x.lat != null && x.lng != null && x.lat !== '' ? x.lat + ',' + x.lng : (x && (x.ja || x.name)) || '');
  /** Google 地圖大眾運輸。from 不給＝從現在位置 */
  const gtransit = (from, to) => 'https://www.google.com/maps/dir/?api=1' + (from ? '&origin=' + enc(pt(from)) : '') + '&destination=' + enc(pt(to)) + '&travelmode=transit';
  const uber = (x) => 'https://m.uber.com/ul/?action=setPickup&pickup=my_location' + (x.lat != null && x.lat !== '' ? '&dropoff[latitude]=' + x.lat + '&dropoff[longitude]=' + x.lng : '&dropoff[formatted_address]=' + enc(x.ja || x.name)) + '&dropoff[nickname]=' + enc(x.ja || x.name);
  const line = (text) => 'https://line.me/R/msg/text/?' + enc(text);
  const gtrans = (sl, tl, text) => 'https://translate.google.com/?sl=' + sl + '&tl=' + tl + '&op=translate&text=' + enc(text || '');

  /* ---------- 逐時天氣 ---------- */
  /** 這一天每個小時人在哪：rows＝當天路線（arrive、leave 分鐘），base＝出門前住的地方，end＝晚上住的地方。回傳 [{h, p}] */
  function where(rows, base, end, from, n) {
    const ok = (p) => p && p.lat != null && p.lng != null && p.lat !== '', L = rows.filter((r) => ok(r.s.data)), out = [];
    for (let h = from; h < from + n; h++) {
      const m = h * 60 + 30, on = L.filter((r) => r.arrive <= m).pop(), last = L[L.length - 1];
      let p = on ? on.s.data : ok(base) ? base : L.length ? L[0].s.data : null;
      if (on && on === last && m > last.leave + 60 && ok(end)) p = end;   // 最後一站離開一小時後，算已經回住宿
      if (p) out.push({ h, p });
    }
    return out;
  }
  const cell = (p) => (+p.lat).toFixed(1) + ',' + (+p.lng).toFixed(1);
  /** 拼成畫面用的一格一格：data＝{位置格: Open-Meteo hourly}。跨過半夜接到隔天 */
  function hours(list, date, data) {
    return list.map(({ h, p }) => {
      const j = data[cell(p)]; if (!j) return null;
      const i = j.time.indexOf(plus(date, Math.floor(h / 24)) + 'T' + pad(h % 24) + ':00'); if (i < 0) return null;
      const pr = j.precipitation_probability[i], mm = j.precipitation[i] || 0;
      return { h: h % 24, t: Math.round(j.temperature_2m[i]), pr: pr == null ? null : pr, mm, code: j.weather_code[i], wet: (pr != null && pr >= 50) || mm >= 0.5, p };
    }).filter(Boolean);
  }
  /** 帶傘提醒：第一個會下雨的小時到最後一個 */
  function rain(H) {
    const w = H.filter((x) => x.wet); if (!w.length) return null;
    return { from: w[0].h, to: (w[w.length - 1].h + 1) % 24, n: w.length, max: Math.max(...w.map((x) => x.pr || 0)) };
  }

  /* ---------- 雨天備案 ---------- */
  const IN = ['美術館・博物館', '百貨・商場', '商店街', '咖啡甜點', '溫泉', '手作・體驗', '伴手禮', '市場'], OUT = ['自然・公園', '山岳・展望', '海岸・湖泊', '花・紅葉', '神社・寺', '城・史蹟', '建築・街景'];
  const km = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((+a.lat + +b.lat) / 2) * r), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * 6371; };
  /** 會淋雨的站，各配幾個收藏裡 8 公里內、沒排過的室內地方。cat(x)＝小類 */
  function wetPlan(rows, places, used, cat) {
    const has = (p) => p.lat != null && p.lat !== '', seen = new Set(used.map((x) => x.gid || x.name)), names = new Set(used.map((x) => x.name));
    const inside = places.filter((q) => has(q.data) && IN.includes(cat(q.data)) && !seen.has(q.data.gid || q.data.name) && !names.has(q.data.name));
    return rows.filter((r) => OUT.includes(cat(r.s.data))).map((r) => ({ s: r.s, alt: !has(r.s.data) ? [] : inside.map((q) => ({ q, km: km(r.s.data, q.data) })).filter((x) => x.km <= 8).sort((a, b) => a.km - b.km).slice(0, 3) }));
  }

  /* ---------- 匯率 ---------- */
  /** rate＝1 外幣換幾台幣；fee＝加 1.5% 海外刷卡手續費（只算外幣換台幣） */
  const toTwd = (n, rate, fee) => n * rate * (fee ? 1.015 : 1), fromTwd = (n, rate) => (rate ? n / rate : 0);
  const quick = (rate) => { const u = [1, 5, 10, 50, 100, 500, 1000, 5000, 10000, 50000, 100000].find((x) => x * rate >= 20) || 1000000; return [u, u * 5, u * 10, u * 50]; };

  /** 該不該提醒末班車：晚上 5 點後、離住宿超過 1.5 公里。回傳 '' | 'soon' | 'now'（8 點後） */
  function lastCall(mins, here, hotel) {
    if (!hotel || (mins >= 240 && mins < 1020)) return '';
    if (here && here.lat != null && hotel.lat != null && km(here, hotel) < 1.5) return '';
    return mins >= 1200 || mins < 240 ? 'now' : 'soon';
  }
  const SHOT = ['交通', '美食', '購物', '藥妝', '優惠券', '其他'];
  const api = { langs, phrases, PH, RULES, rules, stale, clean, yahoo, gtransit, uber, line, gtrans, where, cell, hours, rain, wetPlan, toTwd, fromTwd, quick, lastCall, SHOT, km, IN, OUT };
  if (typeof module !== 'undefined') module.exports = api; else root.TH_TOOLS = api;
})(this);
