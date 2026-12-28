/* 影片 → 畫面＋聲音：在手機裡拆好再送，不用上傳整支影片（螢幕錄影一分鐘常常 50 MB 以上）。
 * TH.grabVideo(file, onStep) → { frames:[{t,u}], audio, dur }。畫面約每秒一張、最多 60 張，字幕看得清楚；聲音轉成 16 kHz 單聲道。 */
(function () {
  'use strict';
  const MAX = 60, SIDE = 960, nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = (el, ev, ms) => new Promise((ok, no) => { const t = setTimeout(() => done(no, new Error('讀不到這支影片')), ms); const good = () => done(ok), bad = () => done(no, new Error('這支影片的格式讀不到')); function done(f, x) { clearTimeout(t); el.removeEventListener(ev, good); el.removeEventListener('error', bad); f(x); } el.addEventListener(ev, good); el.addEventListener('error', bad); });
  async function frames(file, step) {
    const v = document.createElement('video'), url = URL.createObjectURL(file); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'; document.body.appendChild(v);   // iPhone 上沒放進頁面的影片不會解碼
    try {
      const ready = until(v, 'loadeddata', 20000); v.src = url; v.load(); v.play().then(() => v.pause()).catch(() => {}); await ready; v.pause();
      let dur = v.duration; if (!isFinite(dur)) { const w = until(v, 'seeked', 8000).catch(() => {}); v.currentTime = 1e6; await w; dur = v.currentTime; }
      const n = Math.max(1, Math.min(MAX, Math.ceil(dur))), k = Math.min(1, SIDE / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'), s = document.createElement('canvas'), out = [];
      c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); s.width = s.height = 24; const g = c.getContext('2d'), sg = s.getContext('2d', { willReadFrequently: true }); let last = null;
      for (let i = 0; i < n; i++) {
        const t = Math.min(dur - .05, (i + .5) * dur / n), w = until(v, 'seeked', 8000); v.currentTime = Math.max(0, t); await w; await nap(20);
        g.drawImage(v, 0, 0, c.width, c.height); sg.drawImage(c, 0, 0, 24, 24); const p = sg.getImageData(0, 0, 24, 24).data; let d = 999; if (last) { d = 0; for (let q = 0; q < p.length; q++) d = Math.max(d, Math.abs(p[q] - last[q])); }
        if (d > 3) { out.push({ t: Math.round(t * 10) / 10, u: c.toDataURL('image/jpeg', .62) }); last = p; }   // 完全沒動的畫面只留一張；字幕換了就算不同
        if (step) step((i + 1) / n);
      }
      return { out, dur };
    } finally { v.removeAttribute('src'); v.load(); v.remove(); URL.revokeObjectURL(url); }
  }
  function wav(x, rate) {
    const b = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (o, t) => [...t].forEach((q, i) => b.setUint8(o + i, q.charCodeAt(0)));
    s(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true); return new Blob([b.buffer], { type: 'audio/wav' });
  }
  async function sound(file) {   // 沒有聲音、解不開：就不給聲音，畫面照樣能分析
    if (file.size > 250e6) return ''; const AC = window.AudioContext || window.webkitAudioContext, OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!AC || !OC) return '';
    const ac = new AC();
    try {
      const a = await ac.decodeAudioData(await file.arrayBuffer()), sec = Math.min(a.duration, 300), R = 16000, oc = new OC(1, Math.max(1, Math.ceil(sec * R)), R), src = oc.createBufferSource(); src.buffer = a; src.connect(oc.destination); src.start();
      const x = (await oc.startRendering()).getChannelData(0); let m = 0; for (let i = 0; i < x.length; i += 7) m = Math.max(m, Math.abs(x[i])); if (m < .01) return '';   // 錄影時沒開聲音
      return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(wav(x, R)); });
    } catch (e) { return ''; } finally { ac.close().catch(() => {}); }
  }
  TH.grabVideo = async function (file, step) { const f = await frames(file, step), audio = await sound(file); return { frames: f.out, dur: f.dur, audio }; };
})();
