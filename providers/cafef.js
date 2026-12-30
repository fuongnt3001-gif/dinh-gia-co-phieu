// Báo cáo tài chính, sự kiện quyền, số cổ phiếu, bảng giá và khối ngoại từ CafeF.
import { getJSON } from './http.js';
import { dayVN } from './vndirect.js';
const A = 'https://apiweb.cafef.vn/api/v1/BCTC';
// CafeF chuyển điện thoại từ cafef.vn sang m.cafef.vn và ngược lại với máy tính. Bước chuyển đó không kèm quyền CORS nên trình duyệt chặn,
// vì vậy phải gọi đúng địa chỉ dành cho loại máy; đoán sai thì thử địa chỉ còn lại và nhớ cho lần sau.
const BROWSER = typeof window !== 'undefined', hosts = ['cafef.vn', 'm.cafef.vn'];
if (BROWSER && /iPhone|iPod|Android|Mobile/i.test(navigator.userAgent)) hosts.reverse();
async function page(path) {
  const url = (h) => `https://${h}/du-lieu/Ajax/PageNew/${path}`;
  if (!BROWSER) return getJSON(url(hosts[0]));
  let err;
  for (let k = 0; k < 4; k++) {
    const h = hosts[k % 2];
    try { const r = await getJSON(url(h), { tries: 1 }); if (hosts[0] !== h) hosts.reverse(); return r; } catch (e) { if (e.fatal) throw e; err = e; }
    if (k % 2) await new Promise((r) => setTimeout(r, 800));
  }
  throw err;
}
const enc = encodeURIComponent;
const num = (s) => { const x = Number(String(s ?? '').replace(/,/g, '')); return Number.isFinite(x) ? x : NaN; };
const msDate = (s) => dayVN(Number(/-?\d+/.exec(s)[0]) / 1000);

/** Mọi mã đang giao dịch. Từ 28/12/2026 cổ phiếu HNX đã chuyển sang HOSE, nên chỉ còn HOSE (1) và UPCoM (9). */
const CENTER = { 1: 'HOSE', 9: 'UPCOM' };
export async function listing() {
  const j = await getJSON('https://cafef.vn/du-lieu/ajax/pagenew/databusiness/congtyniemyet.ashx?centerid=0&skip=0&take=3000&major=0');
  return j.Data.filter((x) => CENTER[x.TradeCenterId]).map((x) => ({ symbol: x.Symbol, name: x.CompanyName, industry: x.CategoryName || 'Khác', exchange: CENTER[x.TradeCenterId] }));
}

// Mã dòng báo cáo khác nhau theo mẫu biểu, nên nhận diện theo TÊN dòng.
const IS = {
  general: { revenue: /^Doanh thu thuần về bán hàng/, grossProfit: /^Lợi nhuận gộp về bán hàng/, finIncome: /^Doanh thu hoạt động tài chính/, interest: /^Chi phí tài chính/, selling: /^Chi phí bán hàng/, admin: /^Chi phí quản lý/ },
  bank: { nii: /^Thu nhập lãi thuần/, preProvision: /trước chi phí dự phòng/, provision: /^Chi phí dự phòng/ },
  securities: { revenue: /^Doanh thu thuần/, grossProfit: /^Lợi nhuận gộp/, admin: /^Chi phí quản lý/ },
  insurance: { revenue: /^Doanh thu thuần/ },
};
const COMMON_IS = { pretax: /^Tổng lợi nhuận (kế toán|trước thuế)/, netAll: /^Lợi nhuận sau thuế( thu nhập doanh nghiệp| TNDN)?$/, netIncome: /^Lợi nhuận sau thuế của cổ đông/ };
const BS = {
  cash: /^(Tiền và các khoản tương đương|Tiền mặt, vàng)/, stInvest: /^Các khoản đầu tư tài chính ngắn hạn/, receivables: /^Các khoản phải thu ngắn hạn/, inventory: /^Hàng tồn kho/,
  curAssets: /^Tài sản ngắn hạn$/, invProperty: /^Bất động sản đầu tư/, ltInvest: /^(Các khoản đầu tư tài chính dài hạn|Góp vốn, đầu tư dài hạn)/, ltAssets: /^Tài sản dài hạn$/, assets: /^Tổng cộng tài sản/, capital: /^(Tổng cộng nguồn vốn|Tổng nợ phải trả và vốn chủ sở hữu)/,
  liab: /^Nợ phải trả$/, curLiab: /^Nợ ngắn hạn/, ltLiab: /^Nợ dài hạn/, equityAll: /^(Vốn chủ sở hữu|Vốn và các quỹ)$/, charter: /^Vốn đầu tư của chủ sở hữu/,
  capitalSurplus: /^Thặng dư vốn/, retained: /^Lợi nhuận sau thuế chưa phân phối/, minority: /^Lợi ích của cổ đông thiểu số/, loans: /^Cho vay và cho thuê tài chính khách hàng/, deposits: /^Tiền gửi của khách hàng/,
};
const QUARTER_END = { 1: '03-31', 2: '06-30', 3: '09-30', 4: '12-31' };

export function parseStatements(j, END = QUARTER_END) {
  const v = j?.value;
  const T = Object.fromEntries((v?.templace || []).map((t) => [t.code, t.data])), D = Object.fromEntries((v?.data || []).map((t) => [t.code, t.data]));
  if (!T.KQKD || !D.KQKD || !T.CDKT || !D.CDKT) return null;
  const names = T.KQKD.map((x) => x.name);
  const kind = names.some((n) => /^Thu nhập lãi thuần/.test(n)) ? 'bank' : names.some((n) => /bảo hiểm/.test(n)) ? 'insurance' : names.some((n) => /^Lợi nhuận gộp của hoạt động kinh doanh/.test(n)) ? 'securities' : 'general';
  const mapOf = (tpl, defs) => Object.entries(defs).map(([k, re]) => [k, tpl.find((x) => re.test(x.name.trim()))?.code]).filter((x) => x[1]);
  const isMap = mapOf(T.KQKD, { ...COMMON_IS, ...IS[kind] }), bsMap = mapOf(T.CDKT, BS), rows = {};
  for (const [src, map] of [[D.KQKD, isMap], [D.CDKT, bsMap]]) for (const r of src) {
    if (!END[r.quater]) continue;
    const key = `${r.year}-${END[r.quater]}`, o = (rows[key] ||= { end: key, period: r.quater ? `Q${r.quater}/${r.year}` : `Năm ${r.year}` }), m = Object.fromEntries(r.data.map((x) => [x.code, x.value]));
    for (const [k, c] of map) if (typeof m[c] === 'number') o[k] = m[c];
  }
  const quarters = Object.values(rows).sort((a, b) => (a.end < b.end ? -1 : 1));
  quarters.forEach((q, i) => {
    const p = quarters[i - 1];
    // CafeF đôi khi bỏ trống ô tổng: lấy từ dòng tương đương; thiếu cả bảng cân đối thì tạm lấy quý trước cộng lợi nhuận.
    if (!(q.assets > 0)) q.assets = q.capital || (q.curAssets && q.ltAssets ? q.curAssets + q.ltAssets : 0);
    if (!q.equityAll && q.assets > 0 && q.liab > 0) q.equityAll = q.assets - q.liab;
    if (!q.equityAll && p?.equityAll && (q.netIncome || q.netAll)) { for (const k of Object.values(bsMap).length ? Object.keys(BS) : []) q[k] = p[k]; q.equityAll = p.equityAll + (q.netIncome || q.netAll); q.est = 1; }
    // Vốn chủ của cổ đông công ty mẹ; dòng "vốn chủ sở hữu" trên CafeF đã gồm lợi ích cổ đông thiểu số.
    q.equity = q.equityAll - (q.minority || 0);
    if (!q.netIncome && q.netAll) q.netIncome = q.netAll;
    if (kind === 'general') {
      // Lãi hoạt động cốt lõi = lãi gộp − chi phí bán hàng − chi phí quản lý.
      q.ebit = q.grossProfit - Math.abs(q.selling || 0) - Math.abs(q.admin || 0);
      q.interest = Math.abs(q.interest || 0);
    } else if (kind === 'bank') { q.revenue = q.nii; q.ebit = q.preProvision; } else q.ebit = q.pretax;
    // Quý bỏ trống trên nguồn thường hiện là 0 ở mọi dòng.
    if (!q.netIncome && !q.pretax && !q.revenue) q.netIncome = NaN;
  });
  return { kind, quarters: quarters.filter((q) => Number.isFinite(q.netIncome) && q.assets > 0 && q.equityAll) };
}
const report = (s, n, type) => getJSON(`${A}/GetReportSummary?symbol=${enc(s)}&pageIndex=1&pageSize=${n}&reportType=ALL&TypeTime=${type}`);
export const statementsRaw = (s) => report(s, 60, 'QUY');
export const annualRaw = (s) => report(s, 15, 'NAM');

const FLOWS = new Set(['revenue', 'grossProfit', 'finIncome', 'interest', 'selling', 'admin', 'pretax', 'netAll', 'netIncome', 'nii', 'preProvision', 'provision', 'ebit']);
/** Báo cáo năm cho công ty không công bố đủ báo cáo quý (thường gặp ở UPCoM): chia đều lãi lỗ thành 4 quý, nội suy bảng cân đối.
 *  Cả 4 quý chỉ được coi là đã công bố sau khi hết năm 90 ngày. */
export function parseAnnual(j) {
  const st = parseStatements(j, { 0: '12-31' });
  if (!st) return null;
  const out = [];
  st.quarters.forEach((y, i) => {
    const Y = +y.end.slice(0, 4), p = st.quarters[i - 1], prev = p && +p.end.slice(0, 4) === Y - 1 ? p : null;
    for (let k = 1; k <= 4; k++) {
      const q = { ...y, end: `${Y}-${QUARTER_END[k]}`, pub: `${Y + 1}-03-31`, annual: 1 };
      for (const [f, v] of Object.entries(y)) if (typeof v === 'number') q[f] = FLOWS.has(f) ? v / 4 : prev && typeof prev[f] === 'number' ? prev[f] + ((v - prev[f]) * k) / 4 : v;
      out.push(q);
    }
  });
  return { kind: st.kind, quarters: out, annual: true };
}
const days = (a, b) => (new Date(b) - new Date(a)) / 864e5;
// 4 quý cuối liền nhau; được khuyết từng quý lẻ nếu đủ lịch sử, vì alignQuarters sẽ bù quý đó.
const joined = (q) => q.length >= 5 && q.slice(-3).every((x, i) => days(q.at(i - 4).end, x.end) < (q.length >= 8 ? 190 : 100));
/** Báo cáo quý đủ dùng: ít nhất 5 quý, 4 quý cuối liền nhau và không quá cũ so với ngày `today`. */
export const enoughQuarters = (st, today) => { const q = st?.quarters || []; return joined(q) && days(q.at(-1).end, today) < 300; };
export function pickStatements(quarterly, annual, today) {
  if (enoughQuarters(quarterly, today) || !(annual?.quarters.length >= 8)) return quarterly;
  const q = quarterly?.quarters || [];
  return joined(q) && q.at(-1).end >= annual.quarters.at(-1).end ? quarterly : annual;
}
export async function statements(symbol, today = new Date().toISOString().slice(0, 10)) {
  const q = parseStatements(await statementsRaw(symbol));
  return enoughQuarters(q, today) ? q : pickStatements(q, parseAnnual(await annualRaw(symbol).catch(() => null)), today);
}

/** Sự kiện quyền: {d, cash: đồng/cp, stock: tỷ lệ cp mới không trả tiền, rights: tỷ lệ cp mua thêm, issue: số cp phát hành riêng} */
export function parseEvents(j) {
  const out = [];
  for (const e of j?.Data || []) {
    const r = { d: msDate(e.Time), cash: 0, stock: 0, rights: 0, issue: 0, text: e.Text || [] };
    for (const t of r.text) {
      const ab = /tỷ lệ\s*([\d.,]+)\s*:\s*([\d.,]+)/.exec(t), pc = /tỷ lệ\s*([\d.,]+)\s*%/.exec(t);
      const ratio = ab ? num(ab[2]) / num(ab[1]) : pc ? num(pc[1]) / 100 : 0;
      if (/bằng Tiền/i.test(t)) r.cash += ratio * 10000;
      else if (/(Cổ tức|Thưởng) bằng Cổ phiếu/i.test(t)) r.stock += ratio;
      else if (/Bán ưu đãi/i.test(t)) r.rights += ratio;
      else if (/^Phát hành/i.test(t)) { const n = /([\d.]{5,})\s*$/.exec(t); if (n) r.issue += Number(n[1].replace(/\./g, '')) || 0; }
    }
    if (r.cash || r.stock || r.rights || r.issue) out.push(r);
  }
  return out.sort((a, b) => (a.d < b.d ? -1 : 1));
}
export const eventsRaw = (s) => page(`LichSuKien.ashx?Symbol=${enc(s)}`);
export const summaryRaw = (s) => page(`ChiSoTaiChinh.ashx?Symbol=${enc(s)}&TotalRow=1&EndDate=&ReportType=QUY&Sort=DESC`);
export function parseSummary(j) {
  const m = Object.fromEntries((j?.Data || []).map((x) => [x.Code, x.Value]));
  return { shares: num(m.KlcpLuuHanh) || num(m.KlcpNY), eps: num(m.EPScoBan) * 1000, bvps: num(m.GiaTriSoSach) * 1000, pe: num(m['P/E']), note: m.ThoiGian };
}
/** Bảng giá hiện tại: tham chiếu, trần, sàn, khớp lệnh, khối ngoại. */
export async function board(s) {
  const [a, b, f] = await Promise.all([
    page(`RealtimePrice.ashx?Symbol=${enc(s)}`), page(`PriceRealTimeHeader.ashx?Symbol=${enc(s)}`),
    page(`DataHistory/GDKhoiNgoai.ashx?Symbol=${enc(s)}&StartDate=&EndDate=&PageIndex=1&PageSize=20`).catch(() => null),
  ]);
  const x = a.Data || {}, y = b.Data || {}, k = 1000;
  return {
    ref: x.GiaThamChieu * k, ceil: x.GiaTran * k, floor: x.GiaSan * k, open: x.GiaMoCua * k, high: x.GiaCaoNhat * k, low: x.GiaThapNhat * k,
    price: (y.Gia || x.GiaThamChieu) * k, volume: y.KhoiLuong, foreignBuy: x.KhoiLuongNNMua, foreignSell: x.KhoiLuongNNBan, foreignRoom: x.RoomConLai,
    time: y.ThoiGian ? Number(/\d+/.exec(y.ThoiGian)[0]) : null,
    foreign20: (f?.Data?.Data || []).map((r) => ({ d: r.Ngay.split('/').reverse().join('-'), net: r.GTDGRong, own: r.DangSoHuu })).reverse(),
  };
}
