// Chỉ tiêu cơ bản tại một thời điểm. Báo cáo quý chỉ được dùng sau ngày công bố (mặc định cuối quý + 45 ngày),
// để kiểm định lịch sử không "nhìn trước" số liệu.
import { isNum, sum, median, stdev, div, addDays } from './util.js';

export const PUB_LAG = 45;
const FLOW = ['revenue', 'grossProfit', 'ebit', 'netIncome', 'pretax', 'interest', 'preProvision', 'provision'];

/** Vị trí quý mới nhất đã công bố tại ngày `date`. */
export function lastPublished(quarters, date) {
  for (let i = quarters.length - 1; i >= 0; i--) if ((quarters[i].pub || addDays(quarters[i].end, PUB_LAG)) <= date) return i;
  return -1;
}
export function ttm(quarters, i, key) {
  if (i < 3) return NaN;
  let s = 0;
  for (let j = i - 3; j <= i; j++) { if (!isNum(quarters[j][key])) return NaN; s += quarters[j][key]; }
  return s;
}
/** 4 quý liên tiếp phải thật sự liền nhau (không thiếu quý). */
const contiguous = (q, i) => i >= 3 && (new Date(q[i].end) - new Date(q[i - 3].end)) / 864e5 < 285;

/** Lập trước chuỗi TTM cho mọi quý để tính nhanh. */
export function buildTTM(quarters) {
  return quarters.map((q, i) => {
    const t = { end: q.end };
    const ok = contiguous(quarters, i);
    for (const k of FLOW) t[k] = ok ? ttm(quarters, i, k) : NaN;
    t.equity = q.equity; t.assets = q.assets;
    const prev = quarters[i - 4];
    t.avgEquity = prev && isNum(prev.equity) ? (q.equity + prev.equity) / 2 : q.equity;
    t.avgAssets = prev && isNum(prev.assets) ? (q.assets + prev.assets) / 2 : q.assets;
    t.roe = t.avgEquity > 0 ? div(t.netIncome, t.avgEquity) : NaN;
    t.margin = div(t.ebit, t.revenue);
    return t;
  });
}

export function fundamentals(company, date) {
  const Q = company.quarters, T = company.ttm || (company.ttm = buildTTM(Q));
  const i = lastPublished(Q, date);
  if (i < 3 || !isNum(T[i].netIncome) || !(Q[i].equity > 0)) return null;
  const q = Q[i], t = T[i], y = T[i - 4], yq = Q[i - 4];
  const roes = T.slice(Math.max(0, i - 11), i + 1).map((x) => x.roe).filter(isNum);
  const margins = T.slice(Math.max(0, i - 11), i + 1).map((x) => x.margin).filter(isNum);
  const roeMed = median(roes);
  const eNorm = 0.5 * t.netIncome + 0.5 * roeMed * t.avgEquity;
  const cash = (q.cash || 0) + (q.stInvest || 0), liab = isNum(q.liab) ? q.liab : q.assets - q.equity - (q.minority || 0);
  const cagr = (k, n) => { const a = T[i - 4 * n]?.[k], b = t[k]; return a > 0 && b > 0 ? (b / a) ** (1 / n) - 1 : NaN; };
  const wc = (x) => (x ? (x.receivables || 0) + (x.inventory || 0) : NaN);
  return {
    asOf: q.end, period: q.period, annual: !!q.annual, idx: i, date,
    shares: q.shares, equity: q.equity, assets: q.assets, liab, cash, minority: q.minority || 0,
    revenue: t.revenue, grossProfit: t.grossProfit, ebit: t.ebit, netIncome: t.netIncome, pretax: t.pretax, interest: t.interest,
    eNorm, roe: t.roe, roeMed, roeSd: stdev(roes), roa: div(t.netIncome, t.avgAssets),
    margin: t.margin, marginMed: median(margins), grossMargin: div(t.grossProfit, t.revenue),
    revG3: cagr('revenue', 3), niG3: cagr('netIncome', 3),
    revYoY: y && y.revenue > 0 ? t.revenue / y.revenue - 1 : NaN,
    niYoY: y && y.netIncome > 0 ? t.netIncome / y.netIncome - 1 : NaN,
    qNiYoY: yq && yq.netIncome > 0 ? q.netIncome / yq.netIncome - 1 : NaN,
    liabEq: liab / q.equity, netLiabEq: (liab - cash) / q.equity,
    icov: t.interest > 0 && isNum(t.pretax) ? (t.pretax + t.interest) / t.interest : NaN,
    currentRatio: div(q.curAssets, q.curLiab),
    // Phải thu và tồn kho tăng nhanh hơn doanh thu là dấu hiệu lợi nhuận kém chất lượng.
    wcGap: yq && y && wc(yq) > 0 && y.revenue > 0 ? (wc(q) - wc(yq)) / t.revenue : NaN,
    provRatio: t.preProvision > 0 ? t.provision / t.preProvision : NaN,
    loanG: yq && yq.loans > 0 ? q.loans / yq.loans - 1 : NaN,
    lossQuarters: Q.slice(Math.max(0, i - 7), i + 1).filter((x) => x.netIncome < 0).length,
    fscore: fscore(Q, T, i, company), zscore: company.kind === 'general' || company.kind === 'realestate' ? zscore(q, t) : NaN,
  };
}

/** Điểm F theo Piotroski, điều chỉnh cho dữ liệu không có lưu chuyển tiền tệ; quy đổi về thang 9. */
export function fscore(Q, T, i, co) {
  const t = T[i], y = T[i - 4], q = Q[i], p = Q[i - 4];
  if (!y || !p) return null;
  const fin = co.kind !== 'general' && co.kind !== 'realestate', yes = (ok, v) => (ok ? v : null);
  const roa = (x) => div(x.netIncome, x.avgAssets), wc = (x) => (x.receivables || 0) + (x.inventory || 0);
  const from = addDays(q.end, -365), diluted = sum((co.events || []).filter((e) => e.d > from && e.d <= q.end).map((e) => e.rights + e.issue / q.shares));
  const tests = [
    [q.annual ? 'Có lãi trong năm gần nhất' : 'Có lãi trong 4 quý gần nhất', yes(isNum(t.netIncome), t.netIncome > 0)],
    ['Hiệu quả tài sản (ROA) cải thiện', yes(isNum(roa(t)) && isNum(roa(y)), roa(t) > roa(y))],
    ['Lợi nhuận tăng so với cùng kỳ', yes(isNum(t.netIncome) && isNum(y.netIncome), t.netIncome > y.netIncome)],
    ['Phải thu, tồn kho không tăng nhanh hơn doanh thu', yes(!fin && wc(p) > 0 && t.revenue > 0 && y.revenue > 0, wc(q) / t.revenue <= (wc(p) / y.revenue) * 1.02)],
    ['Tỷ trọng nợ trên tài sản không tăng', yes(q.assets > 0 && p.assets > 0, 1 - q.equity / q.assets <= 1 - p.equity / p.assets + 0.005)],
    ['Thanh khoản ngắn hạn cải thiện', yes(!fin && isNum(q.curLiab) && isNum(p.curLiab) && q.curLiab > 0 && p.curLiab > 0, q.curAssets / q.curLiab > p.curAssets / p.curLiab)],
    ['Không pha loãng quá 3% trong năm', diluted <= 0.03],
    ['Biên lợi nhuận gộp cải thiện', yes(co.kind !== 'bank' && isNum(t.grossProfit) && isNum(y.grossProfit) && t.revenue > 0 && y.revenue > 0, t.grossProfit / t.revenue > y.grossProfit / y.revenue)],
    ['Vòng quay tài sản cải thiện', yes(isNum(t.revenue) && isNum(y.revenue) && co.kind !== 'bank', t.revenue / t.avgAssets > y.revenue / y.avgAssets)],
  ];
  const ok = tests.filter((x) => x[1] !== null);
  if (ok.length < 3) return null;
  return { score: (9 * ok.filter((x) => x[1]).length) / ok.length, pass: ok.filter((x) => x[1]).length, of: ok.length, tests };
}

/** Altman Z'' cho thị trường mới nổi, chỉ dùng cho doanh nghiệp phi tài chính. */
export function zscore(q, t) {
  if (![q.curAssets, q.curLiab, q.retained, t.ebit, q.assets].every(isNum)) return NaN;
  const liab = q.assets - q.equity;
  return 3.25 + 6.56 * ((q.curAssets - q.curLiab) / q.assets) + 3.26 * (q.retained / q.assets) + 6.72 * (t.ebit / q.assets) + 1.05 * (q.equity / Math.max(liab, 1));
}
