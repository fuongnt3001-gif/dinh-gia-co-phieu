// Ghép nguồn dữ liệu thành hồ sơ doanh nghiệp: giá gốc và số cổ phiếu tại từng thời điểm quá khứ.
import { isNum, lastLE, median } from './util.js';

/** Ước lượng giá phát hành quyền mua từ phần vốn chủ tăng thêm ngoài lợi nhuận; thiếu dữ liệu thì lấy mệnh giá 10.000 đ. */
export function rightsPrice(e, quarters, steps) {
  const i = quarters.findIndex((q) => q.end >= e.d) - 1;
  if (i < 0 || !quarters[i + 3]) return 10000;
  const a = quarters[i], b = quarters[i + 3], n = sharesAt(steps, a.end);
  const ni = quarters[i + 1].netIncome + quarters[i + 2].netIncome + b.netIncome;
  const x = (b.equity - a.equity - ni + e.cash * n) / (e.rights * n);
  return isNum(x) ? Math.round(Math.min(Math.max(x, 10000), 40000) / 1000) * 1000 : 10000;
}

/** Khôi phục giá gốc (rc) từ giá điều chỉnh bằng lịch sử quyền. */
export function restoreRaw(prices, events) {
  const ev = events.filter((e) => e.cash || e.stock || e.rights);
  let F = 1, k = ev.length - 1;
  const today = prices.length ? prices[prices.length - 1].d : '';
  while (k >= 0 && ev[k].d > today) k--;
  for (let i = prices.length - 1; i >= 0; i--) {
    while (k >= 0 && ev[k].d > prices[i].d) {
      const e = ev[k], s = e.stock + e.rights;
      const raw = (prices[i].c * (1 + s)) / F + e.cash - e.rights * (e.x || 10000);
      if (raw > 0 && raw > prices[i].c * 0.5) F = prices[i].c / raw;
      k--;
    }
    prices[i].rc = prices[i].c / F;
  }
  return prices;
}

/** Số cổ phiếu lưu hành theo thời gian, lùi từ số hiện tại qua từng sự kiện. */
export function shareSteps(now, events, today) {
  const steps = [];
  let s = now;
  for (const e of [...events].reverse()) {
    if (e.d > today || !(e.stock || e.rights || e.issue)) continue;
    steps.push({ d: e.d, after: s });
    s = Math.max((s - e.issue) / (1 + e.stock + e.rights), s * 0.2);
  }
  steps.push({ d: '0000-00-00', after: s });
  return steps.reverse();
}
export const sharesAt = (steps, d) => steps[Math.max(0, lastLE(steps, d, (x) => x.d))].after;

// Doanh nghiệp có năm tài chính lệch năm dương lịch: số tháng cần dời nhãn quý trên CafeF về đúng thời gian thực.
const FISCAL = { HSG: -3, SFC: -3, TCO: -3, CAP: -3, IDV: -3, FIR: -3, TIX: -3, SJ1: -3, CTD: -6, TCH: 3, CMG: 3, ITD: 3, GLT: 3, CRV: 3 };
const QEND = ['03-31', '06-30', '09-30', '12-31'];
const shiftQ = (end, m) => { const n = +end.slice(0, 4) * 4 + (+end.slice(5, 7) / 3 - 1) + m / 3; return `${Math.floor(n / 4)}-${QEND[n % 4]}`; };

/** Dời nhãn quý theo năm tài chính và bù đúng một quý bị thiếu bằng trung bình 4 quý trước (có đánh dấu est). */
export function alignQuarters(symbol, quarters, today) {
  let m = FISCAL[symbol] || 0;
  while (quarters.length && shiftQ(quarters.at(-1).end, m) > today) m -= 3;
  const q = m ? quarters.map((x) => ({ ...x, end: shiftQ(x.end, m) })) : quarters, out = [];
  for (const x of q) {
    const p = out.at(-1);
    if (p && out.length >= 4 && shiftQ(p.end, 6) === x.end) {
      const l = out.slice(-4), g = { ...p, end: shiftQ(p.end, 3), est: 1 };
      for (const k of ['revenue', 'grossProfit', 'ebit', 'netIncome', 'pretax', 'interest', 'preProvision', 'provision']) if (isNum(p[k])) g[k] = l.reduce((s, y) => s + (y[k] || 0), 0) / 4;
      g.period = `Q${+g.end.slice(5, 7) / 3}/${g.end.slice(0, 4)}`; g.equity = p.equity + g.netIncome;
      out.push(g);
    }
    out.push(x);
  }
  return out;
}
const PROPERTY = new Set(['VHM', 'VIC', 'NVL', 'PDR', 'KDH', 'NLG', 'DXG', 'DIG', 'KBC', 'BCM', 'VRE']);

export function assemble({ symbol, name, industry, exchange, prices, statements, events, summary }) {
  const k0 = statements.kind, today = prices[prices.length - 1].d, quarters = alignQuarters(symbol, statements.quarters, today), last = quarters[quarters.length - 1];
  const steps = shareSteps(summary.shares, events, today);
  for (const e of events) if (e.rights) e.x = rightsPrice(e, quarters, steps);
  restoreRaw(prices, events);
  const charterOk = k0 === 'general' && last.charter > 0 && Math.abs(last.charter / 10000 / sharesAt(steps, last.end) - 1) < 0.12;
  for (const q of quarters) {
    const s = sharesAt(steps, q.end);
    // Vốn điều lệ / 10.000 đ là số cổ phiếu chắc chắn nhất ở quá khứ; nếu không dùng được thì lấy theo sự kiện.
    q.shares = charterOk && q.charter > 0 && q.charter / 10000 / s > 0.4 && q.charter / 10000 / s < 2.5 ? q.charter / 10000 : s;
  }
  let kind = k0;
  if (k0 === 'general' && /Bất động sản/.test(industry || '')) {
    const r = median(quarters.slice(-8).map((q) => ((q.inventory || 0) + (q.invProperty || 0)) / q.assets));
    if (r > 0.2 || PROPERTY.has(symbol)) kind = 'realestate';
  }
  return { symbol, name, industry: { bank: 'Ngân hàng', securities: 'Chứng khoán', insurance: 'Bảo hiểm' }[k0] || industry, exchange, kind, quarters, events, steps, prices, sharesNow: summary.shares, summary };
}
/** Số cổ phiếu tại ngày d: số cuối quý gần nhất nhân các đợt phát hành sau quý đó. */
export function sharesOn(co, q, d) {
  const a = sharesAt(co.steps, q.end), b = sharesAt(co.steps, d);
  return q.shares * (isNum(a) && a > 0 ? b / a : 1);
}
