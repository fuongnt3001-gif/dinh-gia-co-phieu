// Đặc trưng, điểm số và khuyến nghị. Xác suất thắng KHÔNG tự đặt ra mà tra từ bảng hiệu chuẩn (data/calibration.json)
// do scripts/calibrate.mjs đo trên dữ liệu lịch sử.
import { isNum, clamp, interp, mean } from './util.js';

/** Trạng thái thị trường chung từ VNINDEX tại vị trí i. */
export function regimeAt(ind, p, i) {
  if (i < 200) return null;
  const c = p[i].c, a = c > ind.ma200[i], b = ind.ma50[i] > ind.ma200[i];
  return { up: a && b, down: !a && !b, above200: a, dist200: c / ind.ma200[i] - 1, r3m: c / p[i - 60].c - 1, rsi: ind.rsi[i] };
}

/** Đặc trưng kỹ thuật tại phiên i. */
export function technicals(p, ind, i, mktR6) {
  if (i < 250) return null;
  const c = p[i].c, ret = (n, skip = 0) => p[i - skip].c / p[i - n].c - 1;
  return {
    close: c, ma20: ind.ma20[i], ma50: ind.ma50[i], ma200: ind.ma200[i],
    d50: c / ind.ma50[i] - 1, d200: c / ind.ma200[i] - 1, cross: ind.ma50[i] / ind.ma200[i] - 1,
    slope200: ind.ma200[i] / ind.ma200[i - 20] - 1,
    r1m: ret(20), r3m: ret(60), r6m: ret(120), r12_1: ret(250, 20), rs6: isNum(mktR6) ? ret(120) - mktR6 : NaN,
    rsi: ind.rsi[i], macdHist: ind.macd.hist[i] / c, macdLine: ind.macd.line[i] / c, macdUp: ind.macd.hist[i] > ind.macd.hist[i - 3],
    adx: ind.adx.adx[i], pdi: ind.adx.pdi[i], mdi: ind.adx.mdi[i], mfi: ind.mfi[i],
    bbPos: (c - ind.bb.lo[i]) / (ind.bb.up[i] - ind.bb.lo[i] || 1),
    atrPct: ind.atr[i] / c, volSurge: ind.vol20[i] > 0 ? p[i].v / ind.vol20[i] : NaN,
    obvUp: ind.obv[i] > ind.obvMa[i], hi250: ind.hi250[i], lo250: ind.lo250[i], dHi: c / ind.hi250[i] - 1, lo20: ind.lo20[i],
    value20: ind.val20[i],
  };
}

const avg = (xs) => { const a = xs.filter(isNum); return a.length ? mean(a) : 50; };

export function scoreValue(mos) { return interp(mos, [[-0.5, 0], [-0.2, 25], [0, 45], [0.2, 65], [0.5, 88], [1, 100]]); }
export function scoreQuality(f, kind) {
  const fin = kind === 'bank' || kind === 'securities' || kind === 'insurance';
  return avg([
    interp(f.roeMed, [[0, 0], [0.08, 35], [0.15, 70], [0.22, 95], [0.3, 100]]),
    interp(f.roe, [[0, 0], [0.08, 35], [0.15, 70], [0.22, 95], [0.3, 100]]),
    f.fscore ? (f.fscore.score / 9) * 100 : NaN,
    interp(f.niYoY, [[-0.5, 0], [0, 45], [0.2, 75], [0.5, 100]]),
    isNum(f.roeSd) ? interp(f.roeSd / Math.max(f.roeMed, 0.03), [[0.1, 100], [0.4, 60], [1, 10], [2, 0]]) : NaN,
    fin ? NaN : interp(f.netLiabEq, [[-0.2, 100], [0.4, 75], [1.2, 40], [2.5, 5]]),
    fin ? NaN : interp(f.wcGap, [[-0.05, 80], [0.02, 60], [0.15, 30], [0.4, 5]]),
    kind === 'bank' ? interp(f.provRatio, [[0.1, 90], [0.3, 60], [0.6, 15]]) : NaN,
    interp(f.lossQuarters, [[0, 80], [1, 45], [3, 10], [5, 0]]),
  ]);
}
export function scoreTrend(t) {
  return avg([
    interp(t.d200, [[-0.25, 5], [0, 45], [0.1, 75], [0.3, 85], [0.6, 55]]),
    t.cross > 0 ? 80 : 25,
    interp(t.slope200, [[-0.04, 5], [0, 45], [0.03, 85]]),
    interp(t.rs6, [[-0.3, 10], [0, 50], [0.3, 90]]),
    interp(t.r12_1, [[-0.4, 10], [0, 45], [0.4, 85], [1, 80]]),
    t.macdHist > 0 ? 70 : 35, t.obvUp ? 65 : 38,
    interp(t.rsi, [[20, 45], [35, 45], [50, 55], [62, 80], [72, 60], [85, 25]]),
  ]);
}
export function scoreRegime(r) { return r ? interp(r.dist200, [[-0.2, 10], [-0.03, 30], [0.03, 65], [0.12, 85], [0.3, 60]]) : 50; }

/** Điểm tổng 0–100. Trọng số cố định, đặt trước khi chạy kiểm định để tránh tối ưu ngược. */
export const SCORE_W = { value: 0.35, quality: 0.25, trend: 0.25, regime: 0.15 };
export function scores(v, f, t, r, kind) {
  const s = { value: scoreValue(clamp(v.mos, -0.9, 3)), quality: scoreQuality(f, kind), trend: scoreTrend(t), regime: scoreRegime(r) };
  s.total = Object.entries(SCORE_W).reduce((a, [k, w]) => a + w * s[k], 0);
  return s;
}
