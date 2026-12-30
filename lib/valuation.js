// Định giá nhiều phương pháp, chọn và đặt trọng số theo loại hình doanh nghiệp.
// Kết quả luôn là một KHOẢNG giá trị: giá trị nội tại phụ thuộc giả định, không có con số chính xác tuyệt đối.
import { isNum, clamp, sum, median, quantile, weightedMedian, rng } from './util.js';

export const PARAMS = {
  rf: 0.044,      // lợi suất trái phiếu Chính phủ 10 năm (~4,3–4,5% đầu tháng 12/2026)
  erp: 0.0813,    // phần bù rủi ro vốn cổ phần nhóm Ba2 (Damodaran, 01/2026)
  gTerm: 0.05,    // tăng trưởng danh nghĩa dài hạn
};
// Lợi suất 10 năm xấp xỉ theo năm, dùng khi kiểm định lịch sử để chi phí vốn không lấy theo hiện tại.
const RF_YEAR = { 2014: 0.075, 2015: 0.067, 2016: 0.065, 2017: 0.056, 2018: 0.047, 2019: 0.043, 2020: 0.029, 2021: 0.022, 2022: 0.035, 2023: 0.03, 2024: 0.028, 2025: 0.034, 2026: 0.043 };
export const paramsAt = (date) => ({ ...PARAMS, rf: RF_YEAR[+date.slice(0, 4)] ?? PARAMS.rf });

export const KIND_LABEL = { bank: 'Ngân hàng', securities: 'Chứng khoán', insurance: 'Bảo hiểm', realestate: 'Bất động sản', general: 'Sản xuất, dịch vụ' };
const WEIGHTS = {
  general: { fcfe: 0.3, ri: 0.25, pe: 0.3, pb: 0.15 },
  realestate: { ri: 0.35, pe: 0.2, pb: 0.45 },
  bank: { ri: 0.4, pbroe: 0.25, pb: 0.2, pe: 0.15 },
  insurance: { ri: 0.4, pbroe: 0.2, pb: 0.25, pe: 0.15 },
  securities: { ri: 0.3, pbroe: 0.15, pb: 0.4, pe: 0.15 },
};
export const METHOD = {
  fcfe: ['Chiết khấu dòng tiền cổ đông', 'Lợi nhuận chuẩn hóa trừ phần phải giữ lại để tăng trưởng, chiết khấu 10 năm và giá trị cuối kỳ'],
  ri: ['Thu nhập thặng dư', 'Vốn chủ sở hữu cộng phần lợi nhuận vượt chi phí vốn'],
  pe: ['So sánh P/E', 'Lợi nhuận chuẩn hóa nhân P/E trung vị 5 năm và của ngành'],
  pb: ['So sánh P/B', 'Giá trị sổ sách nhân P/B trung vị 5 năm và của ngành'],
  pbroe: ['P/B theo ROE bền vững', 'P/B hợp lý suy ra từ ROE, chi phí vốn và tăng trưởng'],
};

export function costOfEquity(beta, mcap, p) {
  const b = clamp(isNum(beta) ? 0.67 * beta + 0.33 : 1, 0.6, 1.7);
  const size = mcap < 1e12 ? 0.025 : mcap < 5e12 ? 0.015 : mcap < 2e13 ? 0.005 : 0;
  return { ke: p.rf + b * p.erp + size, beta: b, size };
}

function residualIncome(f, ke, x) {
  const roe0 = clamp((0.5 * f.roe + 0.5 * f.roeMed) * x.earn, -0.05, 0.35);
  const roeT = ke + clamp(0.25 * (roe0 - ke), -0.03, 0.03), keep = 0.65, w = 0.8;
  let B = f.equity, v = B, ri = 0;
  for (let t = 1; t <= 10; t++) {
    const roe = roe0 + ((roeT - roe0) * (t - 1)) / 9;
    ri = (roe - ke) * B;
    v += ri / (1 + ke) ** t;
    B *= 1 + Math.max(roe, 0) * keep;
  }
  return v + (ri * w) / (1 + ke - w) / (1 + ke) ** 10;
}

function fcfe(f, ke, p, x) {
  if (!(f.eNorm > 0)) return NaN;
  const gT = clamp(p.gTerm + x.gT, 0.02, ke - 0.05), roe0 = clamp(0.5 * f.roe + 0.5 * f.roeMed, 0.04, 0.4), roeT = ke + clamp(0.3 * (roe0 - ke), -0.02, 0.05);
  const gs = [f.revG3, f.niG3, f.revYoY].filter(isNum).map((g) => clamp(g, -0.1, 0.3));
  const g0 = clamp((gs.length ? median(gs) : 0.05) * 0.8 + x.g, -0.05, 0.18);
  let e = f.eNorm * x.earn, v = 0, d = 1;
  for (let t = 1; t <= 10; t++) {
    const k = (t - 1) / 9, g = g0 + (gT - g0) * k, r = roe0 + (roeT - roe0) * k;
    e *= 1 + g; d /= 1 + ke;
    v += e * (1 - clamp(g / r, -0.2, 0.95)) * d;
  }
  return v + ((e * (1 + gT) * (1 - clamp(gT / roeT, 0, 0.9))) / (ke - gT)) * d;
}

const mix = (own, peer) => (isNum(own) && isNum(peer) ? 0.5 * own + 0.5 * peer : isNum(own) ? own : peer);

/** Giá trị vốn chủ (đồng) theo từng phương pháp. x = nhiễu giả định cho mô phỏng. */
function methods(kind, f, mult, ke, p, x) {
  const w = WEIGHTS[kind] || WEIGHTS.general, r = {};
  if (w.ri) r.ri = residualIncome(f, ke, x);
  if (w.fcfe) r.fcfe = fcfe(f, ke, p, x);
  const pe = mix(mult.ownPE, mult.peerPE), pb = mix(mult.ownPB, mult.peerPB);
  if (w.pe && f.eNorm > 0 && isNum(pe)) r.pe = clamp(pe, 4, 28) * f.eNorm * x.earn * x.mult;
  if (w.pb && isNum(pb)) {
    // Điều chỉnh P/B theo ROE hiện tại so với ROE thường có của chính doanh nghiệp.
    const adj = f.roeMed > 0.02 ? clamp((0.5 * f.roe + 0.5 * f.roeMed) / f.roeMed, 0.6, 1.4) : 0.8;
    r.pb = clamp(pb, 0.3, 6) * f.equity * adj * x.mult;
  }
  if (w.pbroe) {
    const g = clamp(p.gTerm + 0.02 + x.gT, 0.03, ke - 0.04), roe = clamp((0.5 * f.roe + 0.5 * f.roeMed) * x.earn, 0.02, 0.24);
    r.pbroe = clamp((roe * 0.85 + ke * 0.15 - g) / (ke - g), 0.3, 3.5) * f.equity;
  }
  return Object.entries(r).filter(([, v]) => isNum(v) && v > 0).map(([id, v]) => ({ id, v, w: w[id] }));
}
function combine(ms) {
  const mid = weightedMedian(ms), W = sum(ms.map((m) => m.w));
  return Math.exp(sum(ms.map((m) => m.w * Math.log(clamp(m.v, mid / 2.5, mid * 2.5)))) / W);
}
const X0 = { earn: 1, g: 0, gT: 0, mult: 1 };

/**
 * @param company {symbol, kind}
 * @param f       kết quả fundamentals()
 * @param mult    {ownPE, ownPB, peerPE, peerPB}
 * @param mkt     {price, beta}  price = giá khớp thực tế (không điều chỉnh)
 */
export function valuate(company, f, mult, mkt, p = PARAMS, sims = 0) {
  if (!f || !(f.shares > 0)) return null;
  const mcap = mkt.price * f.shares, { ke, beta, size } = costOfEquity(mkt.beta, mcap, p);
  const ms = methods(company.kind, f, mult, ke, p, X0);
  if (ms.length < 2) return null;
  const base = combine(ms) / f.shares, W = sum(ms.map((m) => m.w));
  const out = {
    base, ke, beta, sizePremium: size, mos: base / mkt.price - 1,
    methods: ms.map((m) => ({ id: m.id, value: m.v / f.shares, weight: m.w / W })),
    graham: f.netIncome > 0 ? Math.sqrt(22.5 * (f.netIncome / f.shares) * (f.equity / f.shares)) : NaN,
  };
  if (sims) {
    const R = rng(company.symbol + f.asOf), v = [];
    const eSd = clamp(0.1 + 0.6 * (isNum(f.roeSd) ? f.roeSd / Math.max(Math.abs(f.roeMed), 0.05) : 0.3), 0.1, 0.35);
    for (let s = 0; s < sims; s++) {
      const x = { earn: Math.exp(eSd * R.n() - eSd ** 2 / 2), g: 0.03 * R.n(), gT: 0.005 * R.n(), mult: Math.exp(0.18 * R.n()) };
      const m = methods(company.kind, f, mult, Math.max(ke + 0.01 * R.n(), 0.07), p, x);
      if (m.length < 2) continue;
      // Trọng số cũng không chắc chắn: lấy ngẫu nhiên quanh mức gốc để độ lệch giữa các phương pháp đi vào khoảng giá trị.
      for (const k of m) k.w *= -Math.log(1 - R.u());
      v.push(combine(m) / f.shares);
    }
    if (v.length > sims / 2) {
      out.low = quantile(v, 0.1); out.high = quantile(v, 0.9);
      out.q25 = quantile(v, 0.25); out.q75 = quantile(v, 0.75);
      out.pAbove = v.filter((z) => z > mkt.price).length / v.length;
      out.spread = (out.high - out.low) / base;
      const lo = quantile(v, 0.02), hi = quantile(v, 0.98), n = 36, bins = new Array(n).fill(0);
      for (const z of v) if (z >= lo && z <= hi) bins[Math.min(n - 1, Math.floor(((z - lo) / (hi - lo)) * n))]++;
      out.hist = { lo, hi, bins: bins.map((b) => b / v.length) };
    }
  }
  return out;
}

/** Trung vị P/E, P/B của chính cổ phiếu trong `years` năm trước `date`. series: [{d, pe, pb}] tăng dần. */
export function ownMultiples(series, date, years = 5) {
  const from = `${+date.slice(0, 4) - years}${date.slice(4)}`;
  const s = series.filter((x) => x.d < date && x.d >= from);
  const pe = s.map((x) => x.pe).filter((x) => x > 0 && x < 60), pb = s.map((x) => x.pb).filter((x) => x > 0);
  return { ownPE: pe.length >= 12 ? median(pe) : NaN, ownPB: pb.length >= 12 ? median(pb) : NaN };
}
