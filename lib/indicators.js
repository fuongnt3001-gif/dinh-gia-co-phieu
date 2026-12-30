// Chỉ báo kỹ thuật. Mọi hàm trả về mảng cùng độ dài đầu vào, phần chưa đủ dữ liệu là NaN.
// Giá trị tại i chỉ dùng dữ liệu tới i, nên dùng được cho kiểm định lịch sử.
import { isNum } from './util.js';

export function sma(a, n) {
  const r = new Array(a.length).fill(NaN);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    if (i >= n) s -= a[i - n];
    if (i >= n - 1) r[i] = s / n;
  }
  return r;
}
export function ema(a, n) {
  const r = new Array(a.length).fill(NaN), k = 2 / (n + 1);
  let prev = NaN, s = 0, c = 0;
  for (let i = 0; i < a.length; i++) {
    if (!isNum(a[i])) continue;
    if (!isNum(prev)) {
      s += a[i]; c++;
      if (c === n) { prev = s / n; r[i] = prev; }
    } else { prev = a[i] * k + prev * (1 - k); r[i] = prev; }
  }
  return r;
}
export function wilder(a, n, start = 0) {
  const r = new Array(a.length).fill(NaN);
  let s = 0, prev = NaN;
  for (let i = start; i < a.length; i++) {
    const c = i - start + 1;
    if (c < n) s += a[i];
    else if (c === n) { prev = (s + a[i]) / n; r[i] = prev; }
    else { prev = (prev * (n - 1) + a[i]) / n; r[i] = prev; }
  }
  return r;
}
export function rsi(c, n = 14) {
  const up = [0], dn = [0];
  for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1]; up.push(Math.max(d, 0)); dn.push(Math.max(-d, 0)); }
  const u = wilder(up, n, 1), d = wilder(dn, n, 1);
  return c.map((_, i) => (isNum(u[i]) ? (d[i] === 0 ? (u[i] === 0 ? 50 : 100) : 100 - 100 / (1 + u[i] / d[i])) : NaN));
}
export function macd(c, f = 12, s = 26, sig = 9) {
  const a = ema(c, f), b = ema(c, s);
  const line = c.map((_, i) => a[i] - b[i]);
  const signal = ema(line, sig);
  return { line, signal, hist: line.map((x, i) => x - signal[i]) };
}
export function trueRange(h, l, c) {
  return c.map((_, i) => (i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i]));
}
export const atr = (h, l, c, n = 14) => wilder(trueRange(h, l, c), n);
export function adx(h, l, c, n = 14) {
  const p = [0], m = [0];
  for (let i = 1; i < c.length; i++) {
    const u = h[i] - h[i - 1], d = l[i - 1] - l[i];
    p.push(u > d && u > 0 ? u : 0); m.push(d > u && d > 0 ? d : 0);
  }
  const tr = wilder(trueRange(h, l, c), n, 1), P = wilder(p, n, 1), M = wilder(m, n, 1);
  const pdi = c.map((_, i) => (tr[i] ? (100 * P[i]) / tr[i] : NaN)), mdi = c.map((_, i) => (tr[i] ? (100 * M[i]) / tr[i] : NaN));
  const dx = c.map((_, i) => (pdi[i] + mdi[i] ? (100 * Math.abs(pdi[i] - mdi[i])) / (pdi[i] + mdi[i]) : 0));
  return { adx: wilder(dx.map((x) => (isNum(x) ? x : 0)), n, n), pdi, mdi };
}
export function bollinger(c, n = 20, k = 2) {
  const mid = sma(c, n);
  const sd = c.map((_, i) => {
    if (i < n - 1) return NaN;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (c[j] - mid[i]) ** 2;
    return Math.sqrt(s / n);
  });
  return { mid, up: mid.map((m, i) => m + k * sd[i]), lo: mid.map((m, i) => m - k * sd[i]) };
}
export function mfi(h, l, c, v, n = 14) {
  const tp = c.map((x, i) => (h[i] + l[i] + x) / 3);
  return c.map((_, i) => {
    if (i < n) return NaN;
    let p = 0, m = 0;
    for (let j = i - n + 1; j <= i; j++) { const f = tp[j] * v[j]; if (tp[j] > tp[j - 1]) p += f; else if (tp[j] < tp[j - 1]) m += f; }
    return p + m ? (100 * p) / (p + m) : 50;
  });
}
export function obv(c, v) {
  let s = 0;
  return c.map((x, i) => { if (i) s += x > c[i - 1] ? v[i] : x < c[i - 1] ? -v[i] : 0; return s; });
}
export function rollingMax(a, n) {
  return a.map((_, i) => { if (i < n - 1) return NaN; let m = -Infinity; for (let j = i - n + 1; j <= i; j++) if (a[j] > m) m = a[j]; return m; });
}
export function rollingMin(a, n) {
  return a.map((_, i) => { if (i < n - 1) return NaN; let m = Infinity; for (let j = i - n + 1; j <= i; j++) if (a[j] < m) m = a[j]; return m; });
}

/** Tính toàn bộ chỉ báo một lần cho cả chuỗi giá. */
export function computeAll(p) {
  const c = p.map((x) => x.c), h = p.map((x) => x.h), l = p.map((x) => x.l), v = p.map((x) => x.v);
  return {
    ma20: sma(c, 20), ma50: sma(c, 50), ma200: sma(c, 200),
    rsi: rsi(c), macd: macd(c), atr: atr(h, l, c), adx: adx(h, l, c), bb: bollinger(c), mfi: mfi(h, l, c, v),
    obv: obv(c, v), obvMa: sma(obv(c, v), 20),
    vol20: sma(v, 20), val20: sma(p.map((x) => x.v * (x.rc ?? x.c)), 20),
    hi250: rollingMax(h, 250), lo250: rollingMin(l, 250), lo20: rollingMin(l, 20),
  };
}
