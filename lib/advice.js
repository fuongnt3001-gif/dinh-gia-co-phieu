// Từ kết quả phân tích tới xác suất lịch sử và khuyến nghị. Ngưỡng nhóm khớp với bảng hiệu chuẩn.
import { isNum } from './util.js';

export const MOS_CUTS = [-0.3, 0, 0.3], Q_CUTS = [45, 60];
export const MOS_LABEL = ['Đắt hơn giá trị trên 30%', 'Đắt hơn giá trị tới 30%', 'Rẻ hơn giá trị tới 30%', 'Rẻ hơn giá trị trên 30%'];
export const Q_LABEL = ['Chất lượng thấp', 'Chất lượng trung bình', 'Chất lượng cao'];
const bucket = (x, cuts) => cuts.filter((c) => x >= c).length;
/** mos = giá trị / giá − 1. */
export function groupOf(mos, quality, d200) {
  const m = bucket(mos, MOS_CUTS), q = bucket(quality, Q_CUTS), t = d200 > 0 ? 1 : 0;
  return { m, q, t, cell: `${m}|${q}`, full: `${m}|${q}|${t}` };
}

/**
 * Giá trị ước tính: trộn giá trị theo tài chính với giá thị trường theo tỷ lệ sai ít nhất trong lịch sử (k), kèm khoảng nhắm đúng 85% số lần.
 * Các số med, cover… chấm trên những năm mà tham số chưa từng thấy. Khuyến nghị và tỷ lệ thắng vẫn dựa trên giá trị theo tài chính (v.base).
 */
export function fairValue(calib, co, v, price) {
  const a = calib.accuracy?.fair;
  if (!a || !(v.base > 0) || !(price > 0)) return null;
  const id = co.exchange === 'UPCOM' ? 'UPCOM' : co.kind, [lo, hi] = a.range[id] || a.range.general, z = a.test.groups[id] || a.test.all, t = calib.accuracy.touch;
  const value = price * (v.base / price) ** a.k, b = bucket(v.mos, t.cut);
  return { value, low: value * Math.exp(lo), high: value * Math.exp(hi), k: a.k, cover: z.cover, med: z.med, old: z.old, price: z.price, in20: z.in20, n: z.n, from: a.test.from, to: a.test.to, floor: z.floor,
    group: !a.test.groups[id] ? 'mọi cổ phiếu' : id === 'UPCOM' ? 'cổ phiếu UPCoM' : KIND_NAME[id], near: t.near[b], touch: t.share[b] };
}
const KIND_NAME = { bank: 'cổ phiếu ngân hàng', securities: 'cổ phiếu chứng khoán', realestate: 'cổ phiếu bất động sản', general: 'doanh nghiệp sản xuất, dịch vụ' };

/** Tỷ lệ thắng của nhóm tương tự trong lịch sử. Nhóm chi tiết dưới 150 quan sát thì dùng nhóm gộp, không tách theo MA200. */
export function probability(all, S, v, t, exchange) {
  const calib = exchange === 'UPCOM' ? all.upcom : all;
  if (!calib) return null;
  const g = groupOf(v.mos, S.quality, t.d200), pick = (h) => { const G = calib.groups[h]; return G[g.full]?.n >= 150 ? { ...G[g.full], split: true } : { ...G[g.cell], split: false }; };
  if (!(calib.groups[250][g.cell]?.n >= 100 && calib.groups[120][g.cell])) return null;
  return { group: g, label: `${MOS_LABEL[g.m]}, ${Q_LABEL[g.q].toLowerCase()}`, trend: g.t ? 'giá trên MA200' : 'giá dưới MA200', h120: pick(120), h250: pick(250), base120: calib.base[120].win, base250: calib.base[250].win };
}

export const REQUIRED_MOS = 0.3, STOP = 0.25;
const pct = (x, k = 0) => `${(x * 100).toFixed(k).replace('.', ',')}%`;
const ACTION = {
  buy: ['Mua từng phần', 'good'], small: ['Mua thăm dò, tỷ trọng nhỏ', 'good'], wait: ['Theo dõi, chờ giá vượt MA200', 'watch'],
  watch: ['Theo dõi, chưa mua', 'watch'], hold: ['Đang giữ thì giữ, chưa mua mới', 'watch'], avoid: ['Tránh', 'bad'], sell: ['Không mua, cân nhắc giảm nếu đang giữ', 'bad'], none: ['Không đủ cơ sở để khuyến nghị', 'watch'],
};

export function advise({ price, v, f, t, S, reg, kind, stale, exchange }) {
  const up = exchange === 'UPCOM';
  const pro = [], con = [], fin = kind === 'bank' || kind === 'securities' || kind === 'insurance';
  const add = (ok, a, b) => (ok ? pro.push(a) : b && con.push(b));
  if (v.mos >= 0) pro.push(`Giá thấp hơn giá trị theo tài chính: còn cách ${pct(v.mos)} để lên bằng giá trị.`); else con.push(`Giá cao hơn giá trị theo tài chính: cần giảm ${pct(-v.mos)} mới về bằng giá trị.`);
  if (isNum(f.roeMed)) add(f.roeMed >= 0.15, `Sinh lời bền: ROE trung vị 3 năm ${pct(f.roeMed, 1)}.`, f.roeMed < v.ke ? `ROE trung vị 3 năm ${pct(f.roeMed, 1)}, thấp hơn chi phí vốn ${pct(v.ke, 1)}: doanh nghiệp chưa tạo thêm giá trị cho cổ đông.` : null);
  if (isNum(f.niYoY)) add(f.niYoY >= 0.1, `Lợi nhuận ${f.annual ? 'cả năm' : '4 quý'} tăng ${pct(f.niYoY)} so với cùng kỳ.`, f.niYoY < 0 ? `Lợi nhuận ${f.annual ? 'cả năm' : '4 quý'} giảm ${pct(-f.niYoY)} so với cùng kỳ.` : null);
  if (f.netIncome <= 0) con.push(`Đang lỗ trong ${f.annual ? 'năm gần nhất' : '4 quý gần nhất'}.`);
  if (f.lossQuarters >= 2) con.push(f.annual ? `Có ${f.lossQuarters / 4} năm lỗ trong 2 năm gần nhất.` : `Có ${f.lossQuarters} quý lỗ trong 8 quý gần nhất.`);
  if (!fin && isNum(f.netLiabEq)) add(f.netLiabEq < 0.3, 'Nợ phải trả sau khi trừ tiền mặt ở mức thấp so với vốn chủ.', f.netLiabEq > 1.5 ? `Nợ phải trả sau khi trừ tiền mặt gấp ${f.netLiabEq.toFixed(1).replace('.', ',')} lần vốn chủ.` : null);
  if (!fin && f.zscore < 4.15) con.push(`Điểm Altman Z ${f.zscore.toFixed(1).replace('.', ',')}: thuộc vùng rủi ro tài chính cao.`);
  if (!fin && f.wcGap > 0.15) con.push('Phải thu và tồn kho phình nhanh so với doanh thu.');
  if (kind === 'bank' && f.provRatio > 0.5) con.push(`Chi phí dự phòng ăn mất ${pct(f.provRatio)} lợi nhuận trước dự phòng.`);
  if (t) {
    add(t.d200 > 0, `Giá cao hơn trung bình 200 phiên ${pct(t.d200)}.`, `Giá thấp hơn trung bình 200 phiên ${pct(-t.d200)}.`);
    if (isNum(t.rs6)) add(t.rs6 > 0.05, `Mạnh hơn VN-Index ${pct(t.rs6)} trong 6 tháng.`, t.rs6 < -0.05 ? `Yếu hơn VN-Index ${pct(-t.rs6)} trong 6 tháng.` : null);
    if (t.rsi > 75) con.push(`RSI ${t.rsi.toFixed(0)}: giá đã tăng nóng, nên đợi nhịp chỉnh.`);
  }
  if (reg?.down) con.push('VN-Index đang dưới trung bình 200 phiên: thị trường chung chưa thuận lợi trong ngắn hạn.');
  let key = 'none';
  if (S && t && !stale && t.value20 >= 2e9) {
    const g = groupOf(v.mos, S.quality, t.d200);
    if (g.m === 0) key = 'sell';
    else if (g.m === 1) key = g.q === 2 ? 'hold' : 'watch';
    else if (g.q === 0) key = 'avoid';
    else if (g.q === 1) key = 'watch';
    // Trên UPCoM, chỉ nhóm rẻ trên 30% có lãi rõ hơn mặt bằng, và mẫu đo còn ít: không khuyến nghị quá mức mua thăm dò.
    else if (up) key = g.m < 3 ? 'watch' : g.t ? 'small' : 'wait';
    else key = !g.t ? 'wait' : g.m === 3 ? 'buy' : 'small';
  }
  const why = {
    buy: 'Rẻ, chất lượng cao và xu hướng dài hạn ủng hộ. Đây là nhóm có tỷ lệ thắng lịch sử cao nhất.',
    small: up ? 'Rẻ trên 30%, chất lượng cao và giá trên trung bình 200 phiên. Đây là nhóm tốt nhất trên UPCoM, nhưng số mã từng đo còn ít và khó mua bán hơn HOSE, nên chỉ mua tỷ trọng nhỏ.' : 'Chất lượng cao, giá thấp hơn giá trị nhưng biên an toàn chưa tới 30%.',
    wait: up ? 'Rẻ và chất lượng cao, nhưng giá còn dưới trung bình 200 phiên, tức xu hướng dài hạn vẫn giảm.' : 'Rẻ và chất lượng cao, nhưng giá còn dưới trung bình 200 phiên. Trong lịch sử, chờ giá vượt mức này cho tỷ lệ thắng cao hơn.',
    watch: up && v.mos >= 0 && S?.quality >= Q_CUTS[1] ? 'Chất lượng cao nhưng chưa đủ rẻ. Trên UPCoM, nhóm này trong lịch sử chỉ có lãi khoảng một nửa số lần sau 1 năm.' : v.mos >= 0 ? 'Giá rẻ nhưng chất lượng chỉ trung bình. Trong lịch sử, nhóm này không thắng nhiều hơn các mã khác mua cùng thời điểm.' : 'Giá đã cao hơn giá trị theo tài chính và chất lượng chưa nổi bật.',
    hold: 'Doanh nghiệp tốt nhưng giá đã vượt giá trị theo tài chính, không còn biên an toàn.',
    avoid: 'Rẻ nhưng chất lượng thấp: dễ là bẫy giá trị. Tỷ lệ lịch sử của nhóm này bị thổi phồng vì thiếu các mã đã hủy niêm yết.',
    sell: 'Giá cao hơn giá trị theo tài chính trên 30%. Đây là nhóm có tỷ lệ thắng lịch sử thấp nhất.',
    none: !S || !t ? 'Chưa đủ 250 phiên giao dịch, nên app không so được với nhóm tương tự trong quá khứ.'
      : !(t.value20 >= 2e9) ? 'Giá trị giao dịch dưới 2 tỷ đồng mỗi phiên: khó mua bán đúng giá, và nhóm này chưa được kiểm định.'
      : `Báo cáo dùng được mới nhất là ${f.period || 'kỳ trước'}, đã cũ, nên app không đưa ra khuyến nghị.`,
  }[key];
  const tick = (x) => { const s = x < 10000 ? 10 : x < 50000 ? 50 : 100; return Math.round(x / s) * s; };
  // Đang đắt hoặc chưa đủ biên an toàn thì lập kế hoạch theo mức giá nên chờ, không theo giá hiện tại.
  const buyBelow = tick(v.base / (1 + REQUIRED_MOS)), now = price <= buyBelow || key === 'buy' || key === 'small', entry = now ? price : buyBelow;
  return { key, action: ACTION[key][0], tone: ACTION[key][1], why, pro, con, plan: { buyBelow, entry, now, target: tick(v.base), target2: tick(v.high), stop: tick(entry * (1 - STOP)), stopPct: STOP } };
}
