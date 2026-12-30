// Phân tích trọn vẹn một mã: định giá, chất lượng, kỹ thuật, xác suất lịch sử, khuyến nghị. Trả về JSON cho giao diện.
import { isNum } from './util.js';
import { assemble, sharesOn } from './assemble.js';
import { computeAll } from './indicators.js';
import { fundamentals } from './fundamentals.js';
import { valuate, ownMultiples, paramsAt, PARAMS, METHOD, KIND_LABEL } from './valuation.js';
import { technicals, regimeAt, scores } from './signals.js';
import { idxOn, betaAt, monthEnds, multipleSeries, peerOf } from './market.js';
import { probability, fairValue, advise } from './advice.js';

const r = (x, k = 4) => (isNum(x) ? +x.toPrecision(k + 2) : null);

export function analyze(raw, { vni, vInd, peers, calib, board }) {
  if (!raw.prices?.length) throw new Error('Không có dữ liệu giá cho mã này.');
  if (!raw.statements || raw.statements.quarters.length < 5) throw new Error('Nguồn chưa có đủ báo cáo tài chính quý hoặc năm để định giá mã này.');
  if (!(raw.summary?.shares > 0)) throw new Error('Không xác định được số cổ phiếu lưu hành.');
  const co = assemble(raw), P = co.prices, i = P.length - 1, d = P[i].d, ind = computeAll(P);
  const mult = multipleSeries(co, monthEnds(P)), price = board?.price > 0 ? board.price : P[i].rc;
  const f = fundamentals(co, d);
  if (!f) throw new Error('Vốn chủ sở hữu âm hoặc thiếu báo cáo 4 quý liền kề, không định giá được.');
  f.shares = sharesOn(co, co.quarters[f.idx], d);
  const pr = peerOf(peers, co), beta = betaAt(P, i, vni);
  const v = valuate(co, f, { ...ownMultiples(mult, d), peerPE: pr.pe, peerPB: pr.pb }, { price, beta }, PARAMS, 1500);
  if (!v) throw new Error('Không đủ phương pháp định giá phù hợp cho mã này.');
  const vi = idxOn(vni, d), reg = regimeAt(vInd, vni, vi);
  const t = technicals(P, ind, i, vni[vi].c / vni[vi - 120].c - 1);
  const S = t ? scores(v, f, t, reg, co.kind) : null;
  const stale = (new Date(d) - new Date(f.asOf)) / 864e5 > 200, warn = [];
  if (stale && !f.annual) warn.push(`Báo cáo mới nhất là ${f.period}, đã cũ. Giá trị theo tài chính có thể lạc hậu.`);
  if (t && t.value20 < 2e9) warn.push('Thanh khoản dưới 2 tỷ đồng/phiên: khó mua bán đúng giá, và nằm ngoài nhóm đã kiểm định.');
  if (v.spread > 1.3) warn.push('Các giả định cho kết quả rất khác nhau, nên khoảng giá trị rộng và độ tin cậy thấp.');
  if (f.netIncome <= 0) warn.push(`Doanh nghiệp lỗ trong ${f.annual ? 'năm báo cáo gần nhất' : '4 quý gần nhất'}, định giá chủ yếu dựa vào giá trị sổ sách.`);
  if (f.netIncome > 0 && f.roe > 2 * Math.max(f.roeMed, 0.02)) warn.push('Lợi nhuận gần đây cao bất thường so với nhiều năm, có thể gồm khoản thu một lần.');
  const gap = co.quarters.slice(f.idx - 3, f.idx + 1).filter((q) => q.est).map((q) => q.period);
  if (gap.length) warn.push(`CafeF thiếu báo cáo ${gap.join(', ')}; app tạm tính từ các quý trước nên kết quả kém chắc chắn hơn.`);
  if (v.mos < -0.6) warn.push('Giá thị trường gấp nhiều lần giá trị theo tài chính. Thị trường có thể đang trả cho kỳ vọng tương lai mà báo cáo tài chính chưa thể hiện; mô hình này không đo được phần đó.');
  if (v.mos > 1) warn.push('Giá trị theo tài chính gấp hơn hai lần giá. Chênh lệch lớn như vậy thường báo hiệu rủi ro mà số liệu chưa phản ánh, không hẳn là món hời.');
  if (f.annual) warn.push(`Công ty không công bố đủ báo cáo quý, nên app dùng báo cáo cả năm (${f.period.toLowerCase()}). Kết quả kinh doanh sau đó chưa được tính vào.`);
  else if (co.quarters.length < 12) warn.push(`Nguồn chỉ có ${co.quarters.length} quý báo cáo dùng được, nên app chưa so được nhiều năm; kết quả kém chắc chắn hơn.`);
  if (!t) warn.push('Chưa đủ 250 phiên giao dịch để chấm điểm xu hướng.');

  // Lịch sử giá trị theo tài chính theo tháng, chỉ dùng số liệu đã công bố khi đó; quy về giá điều chỉnh để vẽ cùng đồ thị giá.
  const hist = [];
  for (const m of monthEnds(P).slice(-61, -1)) {
    const k = idxOn(P, m), ff = fundamentals(co, m);
    if (!ff || k < 60) continue;
    ff.shares = sharesOn(co, co.quarters[ff.idx], m);
    const h = valuate(co, ff, { ...ownMultiples(mult, m), peerPE: pr.pe, peerPB: pr.pb }, { price: P[k].rc, beta: betaAt(P, k, vni) }, paramsAt(m), 120);
    if (h?.low) { const a = P[k].c / P[k].rc; hist.push([m, Math.round(h.low * a), Math.round(h.base * a), Math.round(h.high * a)]); }
  }
  hist.push([d, Math.round(v.low), Math.round(v.base), Math.round(v.high)]);

  const prob = S && t.value20 >= 2e9 && !stale ? probability(calib, S, v, t, co.exchange) : null, rel = fairValue(calib, co, v, price);
  const advice = advise({ price, v, f, t, S, reg, kind: co.kind, stale, exchange: co.exchange });
  // Đồ thị 5 năm: năm gần nhất theo phiên, trước đó lấy mỗi tuần một điểm.
  const keep = [];
  for (let k = Math.max(0, i - 1249); k <= i; k++) if (k > i - 250 || (i - k) % 5 === 0) keep.push(k);
  const at = (a, k) => (isNum(a[k]) ? Math.round(a[k]) : null);
  return {
    symbol: co.symbol, name: co.name, industry: co.industry, exchange: co.exchange, kind: co.kind, kindLabel: KIND_LABEL[co.kind], date: d, period: f.period,
    price, board: board || null, prev: P[i - 1]?.rc, shares: Math.round(f.shares), mcap: Math.round(price * f.shares),
    value: { low: Math.round(v.low), base: Math.round(v.base), high: Math.round(v.high), mos: r(v.base / price - 1), ke: r(v.ke), beta: r(v.beta), pAbove: r(v.pAbove), graham: isNum(v.graham) ? Math.round(v.graham) : null, hist: v.hist && { lo: Math.round(v.hist.lo), hi: Math.round(v.hist.hi), bins: v.hist.bins.map((b) => r(b, 1)) },
      methods: v.methods.map((m) => ({ id: m.id, name: METHOD[m.id][0], note: METHOD[m.id][1], value: Math.round(m.value), weight: r(m.weight) })).sort((a, b) => b.weight - a.weight) },
    rel: rel && { ...rel, value: Math.round(rel.value), low: Math.round(rel.low), high: Math.round(rel.high) },
    scores: S && Object.fromEntries(Object.entries(S).map(([k, x]) => [k, Math.round(x)])),
    prob, advice, warn,
    fin: { eps: Math.round(f.netIncome / f.shares), bvps: Math.round(f.equity / f.shares), pe: f.netIncome > 0 ? r((price * f.shares) / f.netIncome) : null, pb: r((price * f.shares) / f.equity), peerPE: r(pr.pe), peerPB: r(pr.pb), roe: r(f.roe), roeMed: r(f.roeMed), revYoY: r(f.revYoY), niYoY: r(f.niYoY), qNiYoY: r(f.qNiYoY), revG3: r(f.revG3), niG3: r(f.niG3), grossMargin: r(f.grossMargin), liabEq: r(f.liabEq), icov: r(f.icov), currentRatio: r(f.currentRatio), zscore: r(f.zscore), provRatio: r(f.provRatio), loanG: r(f.loanG) },
    fscore: f.fscore && { score: r(f.fscore.score), pass: f.fscore.pass, of: f.fscore.of, tests: f.fscore.tests.filter((x) => x[1] !== null) },
    tech: t && Object.fromEntries(['ma20', 'ma50', 'ma200', 'd50', 'd200', 'cross', 'r1m', 'r3m', 'r6m', 'r12_1', 'rs6', 'rsi', 'macdHist', 'macdUp', 'adx', 'pdi', 'mdi', 'mfi', 'bbPos', 'atrPct', 'volSurge', 'obvUp', 'hi250', 'lo250', 'value20'].map((k) => [k, typeof t[k] === 'boolean' ? t[k] : r(t[k])])),
    market: reg && { up: reg.up, down: reg.down, dist200: r(reg.dist200), r3m: r(reg.r3m), vni: vni[vi].c },
    annual: f.annual,
    quarters: f.annual ? co.quarters.filter((_, k) => k % 4 === 3).slice(-13).map((q) => [q.period, r(isNum(q.revenue) ? q.revenue * 4 : null, 4), r(q.netIncome * 4, 4)]) : co.quarters.slice(-13).map((q) => [q.period, r(q.revenue ?? null, 4), r(q.netIncome, 4)]),
    chart: { d: keep.map((k) => P[k].d), c: keep.map((k) => Math.round(P[k].c)), ma200: keep.map((k) => at(ind.ma200, k)), value: hist },
  };
}
