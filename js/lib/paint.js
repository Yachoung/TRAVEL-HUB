/* 照片 → 手繪水彩（在手機裡算，照片不會上傳）。跟 tools/handdrawn 的 paint() 同一套步驟的精簡版。
 * 用法：new Worker('js/lib/paint.js')，postMessage({data, w, h, style})，回傳 {data} */
'use strict';
const STYLES = { water: { sat: 1.2, light: 0.65, contrast: 0.69, ink: 1.05, R: 5 }, line: { sat: 0.55, light: 0.8, contrast: 0.5, ink: 1.35, R: 6 }, soft: { sat: 1.05, light: 0.76, contrast: 0.52, ink: 0.55, R: 7 } };
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
function blur(a, w, h, s) { // 三次方框模糊近似高斯
  const r = Math.max(1, Math.round(s * 1.0)); let src = a, dst = new Float32Array(a.length);
  for (let k = 0; k < 2; k++) {
    for (let y = 0; y < h; y++) { let t = 0; for (let i = -r; i <= r; i++) t += src[y * w + cl(i, 0, w - 1)]; for (let x = 0; x < w; x++) { dst[y * w + x] = t / (2 * r + 1); t += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
    const o = new Float32Array(a.length);
    for (let x = 0; x < w; x++) { let t = 0; for (let i = -r; i <= r; i++) t += dst[cl(i, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { o[y * w + x] = t / (2 * r + 1); t += dst[Math.min(h - 1, y + r + 1) * w + x] - dst[Math.max(0, y - r) * w + x]; } }
    src = o;
  }
  return src;
}
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function noise(w, h, s) { const gw = Math.ceil(w / s) + 2, gh = Math.ceil(h / s) + 2, g = Float32Array.from({ length: gw * gh }, rnd), o = new Float32Array(w * h), sm = (t) => t * t * (3 - 2 * t); for (let y = 0; y < h; y++) { const v = y / s, b = v | 0, fy = sm(v - b); for (let x = 0; x < w; x++) { const u = x / s, a = u | 0, fx = sm(u - a), i = b * gw + a; o[y * w + x] = (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + gw] * (1 - fx) + g[i + gw + 1] * fx) * fy; } } return o; }
function paint(px, w, h, st) {
  const n = w * h, C = [0, 1, 2].map(() => new Float32Array(n)), Y = new Float32Array(n); seed = 7;
  for (let i = 0; i < n; i++) Y[i] = (0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]) / 255;
  const s = []; for (let i = 0; i < n; i += 7) if (px[4 * i + 3] > 150) s.push(Y[i]); s.sort((a, b) => a - b); if (!s.length) return px;
  const lo = s[(s.length * 0.02) | 0], hi = s[(s.length * 0.98) | 0], md = cl((s[s.length >> 1] - lo) / (hi - lo + 1e-3), 0.08, 0.95) * st.contrast + (1 - st.contrast) * 0.62, g = cl(Math.log(st.light) / Math.log(md), 0.42, 1.25);
  for (let i = 0; i < n; i++) { let l = cl((Y[i] - lo) / (hi - lo + 1e-3), 0, 1) * st.contrast + (1 - st.contrast) * 0.62; l = 0.1 + 0.88 * Math.pow(l, g); const k = st.sat * Math.min(3, Math.max(0.6, l / (Y[i] + 0.04))); for (let c = 0; c < 3; c++) C[c][i] = cl(l + (px[4 * i + c] / 255 - Y[i]) * k + [0.012, 0.004, -0.014][c], 0, 1); }
  const L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = 0.299 * C[0][i] + 0.587 * C[1][i] + 0.114 * C[2][i];
  // 筆觸：八方向 Kuwahara，積分圖算四角＋四邊，手機也算得動
  const R = st.R, W1 = w + 1, I = C.concat([L]).map((a) => { const t = new Float64Array(W1 * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += a[y * w + x]; t[(y + 1) * W1 + x + 1] = t[y * W1 + x + 1] + r; } } return t; });
  const Q = new Float64Array(W1 * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { const v = L[y * w + x]; r += v * v; Q[(y + 1) * W1 + x + 1] = Q[y * W1 + x + 1] + r; } }
  const box = (t, a, b, c, d) => t[d * W1 + c] - t[b * W1 + c] - t[d * W1 + a] + t[b * W1 + a], O = [0, 1, 2].map(() => new Float32Array(n)), h2 = R >> 1, B = [[-R, -R, 0, 0], [0, -R, R, 0], [-R, 0, 0, R], [0, 0, R, R], [-h2, -R, h2, 0], [-h2, 0, h2, R], [-R, -h2, 0, h2], [0, -h2, R, h2]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let S = 0, a = 0, b = 0, c = 0; for (const q of B) { const x0 = cl(x + q[0], 0, w - 1), y0 = cl(y + q[1], 0, h - 1), x1 = cl(x + q[2] + 1, x0 + 1, w), y1 = cl(y + q[3] + 1, y0 + 1, h), A = (x1 - x0) * (y1 - y0), m = box(I[3], x0, y0, x1, y1) / A, v = Math.max(0, box(Q, x0, y0, x1, y1) / A - m * m), k = 1 / (1e-7 + v * v * v * 1e4 + 1e-6); S += k; a += k * box(I[0], x0, y0, x1, y1) / A; b += k * box(I[1], x0, y0, x1, y1) / A; c += k * box(I[2], x0, y0, x1, y1) / A; } const i = y * w + x; O[0][i] = a / S; O[1][i] = b / S; O[2][i] = c / S; }
  // 顏料深淺、顆粒，再疊墨線
  const n1 = noise(w, h, 60), n2 = noise(w, h, 4), n3 = noise(w, h, 34), b1 = blur(L, w, h, 1), b2 = blur(L, w, h, 2.6), al = new Float32Array(n); for (let i = 0; i < n; i++) al[i] = px[4 * i + 3] / 255; const as = blur(al, w, h, 2), out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) { const d = 1 + 0.09 * n1[i] + 0.05 * n2[i]; let e = cl((b2[i] - b1[i] - 0.012) * 15 * (1 + 0.3 * n3[i]), 0, 1) * st.ink; if (al[i] > 0.02) e = Math.max(e, cl(1 - Math.abs(as[i] - 0.55) * 3.4, 0, 1) * 0.75 * cl(0.85 + 0.4 * n3[i], 0.3, 1)); e = Math.min(e, 1) * 0.88; const ink = [0.27, 0.2, 0.17]; for (let c = 0; c < 3; c++) out[4 * i + c] = 255 * ((1 - (1 - O[c][i]) * d) * (1 - e) + ink[c] * e); out[4 * i + 3] = 255 * al[i]; }
  return out;
}
if (typeof module !== 'undefined') module.exports = { paint, STYLES }; else self.onmessage = (ev) => { const { data, w, h, style } = ev.data, o = paint(data, w, h, STYLES[style] || STYLES.water); self.postMessage({ data: o, w, h }, [o.buffer]); };
