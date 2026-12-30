/* 購物清單的分類：大分類＋細分類，舊資料的分類在這裡對過來（不用改舊資料）。畫面在 js/modules/souvenir.js
 * souvenir 存 cat（大分類）和 sub（細分類，可以自己取名）。後端和舊資料的 零食／藥品保健／用品 由 of() 換成新的。
 */
(function (root) {
  'use strict';
  const MAIN = ['藥品', '食品', '家電', '百貨', '美妝', '其他'];
  const SUB = {
    藥品: ['感冒・喉嚨', '腸胃', '眼藥水', '護眼・葉黃素', '關節・痠痛', '睡眠', '減脂', '健腦', '維他命', '皮膚・外傷', '牙齒・口腔', '頭髮'],
    食品: ['零食', '甜點・禮盒', '泡麵・湯', '調味料', '飲料・茶'],
    家電: ['美容', '廚房', '3C・相機', '生活'],
    百貨: ['廚房用品', '生活用品', '衣服・鞋子', '文具・玩具']
  };
  /* 由上往下，先對到的算 */
  const RULE = [
    ['眼藥水', /眼藥水|目薬|點眼|サンテ|Vロート/], ['護眼・葉黃素', /葉黃素|護眼|ルテイン|藍莓|ブルーベリー/], ['牙齒・口腔', /牙線|牙膏|牙刷|漱口|歯|フロス/],
    ['感冒・喉嚨', /感冒|喉|咳|鼻|退燒|かぜ|パブロン|ルル/], ['腸胃', /胃|腸|便秘|消化|益生菌|整腸/], ['關節・痠痛', /痠痛|酸痛|貼布|關節|膝|腰|休足|沙隆巴斯|サロンパス|軟骨/],
    ['睡眠', /睡眠|助眠|眠/], ['減脂', /脂肪|減脂|內脂|内脂/], ['健腦', /記憶|銀杏|健腦|イチョウ/], ['頭髮', /育毛|養髮|生髮|頭皮/], ['皮膚・外傷', /軟膏|皮膚|蚊蟲|止癢|OK繃|痘|傷口|護手|ムヒ/], ['維他命', /維他命|維生素|ビタミン|膠原蛋白|鐵劑|鋅/]
  ];
  const APPLIANCE = /吹風機|電鍋|電子鍋|烤箱|咖啡機|美容儀|電動|刮鬍刀|耳機|相機|充電器|行動電源|吸塵器|熨斗|剃刀|ドライヤー|炊飯器/;
  const LIMIT = '每種最多 12 瓶（盒），全部最多 36';   // 和後端 gift.read 同一句
  const NOLIMIT = ['牙齒・口腔', '頭髮'];
  const guess = (t) => (RULE.find((r) => r[1].test(t)) || [''])[0];

  /** 這一項算哪一類：回 [大分類, 細分類]，沒分過回 ['', ''] */
  function of(d) {
    const c = String((d && d.cat) || ''), s = String((d && d.sub) || ''), t = [d && d.name, d && d.local].join(' ');
    if (c === '零食') return ['食品', s || '零食'];
    if (c === '藥品保健') return ['藥品', s || guess(t)];
    if (c === '用品') return [APPLIANCE.test(t) ? '家電' : '百貨', s];
    if (c === '藥品') return [c, s || guess(t)];
    return MAIN.includes(c) ? [c, s] : ['', ''];
  }
  /** 細分類的選單：內建的，加上大家自己取過的 */
  const subs = (cat, docs) => [...new Set((SUB[cat] || []).concat((docs || []).map((d) => of(d)).filter((x) => x[0] === cat && x[1]).map((x) => x[1])))];
  /** 選成藥品就帶上攜帶上限，改成別類就拿掉；其他提醒不動 */
  const carry = (list, cat, sub) => { const L = (list || []).filter((x) => x !== LIMIT); return cat === '藥品' && !NOLIMIT.includes(sub) ? L.concat(LIMIT) : L; };
  /** 照分類排成一組一組：[{ cat, sub, items }] */
  function group(items) {
    const G = {}; items.forEach((x) => { const [c, s] = of(x.data), k = c + '|' + s; (G[k] = G[k] || { cat: c, sub: s, items: [] }).items.push(x); });
    const at = (L, v) => { const i = L.indexOf(v); return i < 0 ? 99 : i; };
    return Object.values(G).sort((a, b) => at(MAIN, a.cat) - at(MAIN, b.cat) || at(SUB[a.cat] || [], a.sub) - at(SUB[b.cat] || [], b.sub) || (a.sub < b.sub ? -1 : 1));
  }
  /* 在哪個國家買得到。歐洲各國算同一區（使用者 2026-12-29：歐洲只看得到歐洲買得到的），其他一國就是一國 */
  const EU = '歐洲,奧地利,德國,捷克,瑞士,法國,義大利,英國,愛爾蘭,西班牙,葡萄牙,荷蘭,比利時,盧森堡,匈牙利,波蘭,斯洛伐克,斯洛維尼亞,克羅埃西亞,希臘,冰島,挪威,瑞典,丹麥,芬蘭,愛沙尼亞,拉脫維亞,立陶宛,羅馬尼亞,保加利亞,塞爾維亞,蒙特內哥羅,列支敦斯登,摩納哥,梵蒂岡,馬爾他'.split(',');
  const NEAR = '日本,韓國,台灣,泰國,越南,新加坡,馬來西亞,印尼,菲律賓,香港,美國,加拿大,澳洲,紐西蘭'.split(',');
  const countries = (t) => [...new Set(String(t || '').replace(/臺/g, '台').split(/[、，,\/・\s]+/).filter(Boolean))], inEU = (c) => EU.includes(c);
  /** 這個國家的東西，去 tripCountry 這趟買得到嗎。沒寫國家的不算 */
  const sells = (country, tripCountry) => { const a = countries(country), b = countries(tripCountry); return a.some((x) => b.some((y) => x === y || (inEU(x) && inEU(y)))); };
  /* 搜尋：品名、當地名稱、店、說明、分類、國家都找；打好幾個詞就要全部有。全形半形、大小寫不分 */
  const norm = (t) => String(t || '').normalize('NFKC').toLowerCase().replace(/臺/g, '台');
  const text = (d) => norm([d.name, d.local, d.shop, d.note, d.city, d.country].concat(of(d)).join(' ')), match = (hay, q) => norm(q).split(/\s+/).every((w) => hay.includes(w));
  const api = { text, match, EU, NEAR, countries, inEU, sells, MAIN, SUB, of, subs, carry, group, LIMIT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TH_SHOPCAT = api;
})(typeof window !== 'undefined' ? window : this);
