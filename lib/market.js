// Phép tính dùng chung cho app và kiểm định: chỉ số thị trường, beta, chuỗi P/E - P/B theo tháng, bội số ngành.
import { isNum, lastLE, median, clamp } from './util.js';
import { buildTTM, lastPublished } from './fundamentals.js';
import { sharesOn } from './assemble.js';

export const idxOn = (prices, d) => lastLE(prices, d, (x) => x.d);

/** Beta theo lợi suất tuần (5 phiên) trong ~2 năm tới phiên i. */
export function betaAt(prices, i, index, weeks = 100) {
  const x = [], y = [];
  for (let k = 0; k < weeks; k++) {
    const b = i - 5 * k, a = b - 5;
    if (a < 0) break;
    const mb = idxOn(index, prices[b].d), ma = idxOn(index, prices[a].d);
    if (ma < 0 || mb <= ma) continue;
    y.push(prices[b].c / prices[a].c - 1); x.push(index[mb].c / index[ma].c - 1);
  }
  if (x.length < 40) return NaN;
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let c = 0, v = 0;
  for (let k = 0; k < x.length; k++) { c += (x[k] - mx) * (y[k] - my); v += (x[k] - mx) ** 2; }
  return v ? clamp(c / v, -1, 3) : NaN;
}

/** Ngày giao dịch cuối cùng của từng tháng. */
export function monthEnds(prices) {
  const r = [];
  for (let i = 0; i < prices.length; i++) if (i === prices.length - 1 || prices[i].d.slice(0, 7) !== prices[i + 1].d.slice(0, 7)) r.push(prices[i].d);
  return r;
}

/** Chuỗi P/E, P/B cuối tháng, chỉ dùng báo cáo đã công bố tại ngày đó. */
export function multipleSeries(co, dates) {
  const T = co.ttm || (co.ttm = buildTTM(co.quarters)), out = [];
  for (const d of dates) {
    const i = idxOn(co.prices, d);
    if (i < 0) continue;
    const q = lastPublished(co.quarters, d);
    if (q < 3) continue;
    const m = co.prices[i].rc * sharesOn(co, co.quarters[q], d), ni = T[q].netIncome, eq = co.quarters[q].equity;
    out.push({ d, pe: ni > 0 ? m / ni : NaN, pb: eq > 0 ? m / eq : NaN });
  }
  return out;
}

/** UPCoM so với UPCoM: mã ở đây thường được trả bội số thấp hơn vì khó mua bán và công bố thông tin ít hơn. */
export const peerKey = (x, ind = x.industry) => (x.exchange === 'UPCOM' ? 'U:' : '') + ind;
export const peerOf = (table, c) => table[peerKey(c)] || table[peerKey(c, '_all')] || table._all;
/** Trung vị bội số theo sàn và ngành tại một ngày; ngành dưới 6 mã dùng toàn sàn đó. rows: [{exchange, industry, pe, pb}] */
export function peerTable(rows) {
  const t = {};
  for (const ex of ['HOSE', 'UPCOM']) { const a = rows.filter((r) => (r.exchange === 'UPCOM') === (ex === 'UPCOM')); if (a.length) for (const [k, v] of Object.entries(peersOf(a))) t[peerKey({ exchange: ex }, k)] = v; }
  return t;
}
function peersOf(rows) {
  const by = {}, pick = (a, k) => { const v = a.map((x) => x[k]).filter((x) => x > 0 && x < 60); return v.length >= 4 ? median(v) : NaN; };
  for (const r of rows) (by[r.industry] ||= []).push(r);
  const all = { pe: pick(rows, 'pe'), pb: pick(rows, 'pb'), n: rows.length }, t = { _all: all };
  for (const [k, a] of Object.entries(by)) { const pe = pick(a, 'pe'), pb = pick(a, 'pb'); t[k] = a.length >= 6 ? { pe: isNum(pe) ? pe : all.pe, pb: isNum(pb) ? pb : all.pb, n: a.length } : { ...all, fallback: true }; }
  return t;
}
