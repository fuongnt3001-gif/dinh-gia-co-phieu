export const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const sum = (a) => a.reduce((s, x) => s + x, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : NaN);
export const div = (a, b) => (isNum(a) && isNum(b) && b !== 0 ? a / b : NaN);
export function stdev(a) {
  if (a.length < 2) return NaN;
  const m = mean(a);
  return Math.sqrt(sum(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}
export function quantile(a, q) {
  const s = a.filter(isNum).sort((x, y) => x - y);
  if (!s.length) return NaN;
  const p = (s.length - 1) * q, i = Math.floor(p);
  return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * (p - i);
}
export const median = (a) => quantile(a, 0.5);
export function weightedMedian(items) {
  const s = items.filter((x) => isNum(x.v) && x.w > 0).sort((a, b) => a.v - b.v);
  const half = sum(s.map((x) => x.w)) / 2;
  let c = 0;
  for (const x of s) { c += x.w; if (c >= half) return x.v; }
  return NaN;
}
/** Nội suy tuyến tính từng đoạn: pts = [[x0,y0],[x1,y1],...] tăng dần theo x. */
export function interp(x, pts) {
  if (!isNum(x)) return NaN;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}
export function addDays(iso, n) {
  const t = new Date(iso + 'T00:00:00Z');
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const u = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, n };
}
/** Khoảng tin cậy Wilson cho tỷ lệ k/n. */
export function wilson(k, n, z = 1.96) {
  if (!n) return [NaN, NaN];
  const p = k / n, d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n), r = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - r) / d, (c + r) / d];
}
/** Vị trí phần tử cuối cùng có key <= x trong mảng đã sắp tăng dần; -1 nếu không có. */
export function lastLE(arr, x, key = (v) => v) {
  let lo = 0, hi = arr.length - 1, r = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (key(arr[m]) <= x) { r = m; lo = m + 1; } else hi = m - 1;
  }
  return r;
}
