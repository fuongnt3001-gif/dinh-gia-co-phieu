// Giá lịch sử (đã điều chỉnh cổ tức, chia tách) từ máy chủ biểu đồ của VNDirect.
import { getJSON } from './http.js';
const B = 'https://dchart-api.vndirect.com.vn/dchart';
export const dayVN = (sec) => new Date((sec + 7 * 3600) * 1000).toISOString().slice(0, 10);

/** Trả về [{d, o, h, l, c, v}] tăng dần theo ngày; giá theo đồng. */
export async function history(symbol, from = 1262304000, to = Math.floor(Date.now() / 1000) + 86400, scale = 1000) {
  const j = await getJSON(`${B}/history?resolution=D&symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}`);
  const out = [];
  for (let i = 0; i < (j.t || []).length; i++) {
    const r = { d: dayVN(j.t[i]), o: j.o[i] * scale, h: j.h[i] * scale, l: j.l[i] * scale, c: j.c[i] * scale, v: j.v[i] || 0 };
    if (!(r.c > 0)) continue;
    if (!(r.o > 0)) r.o = r.c;
    r.h = Math.max(r.h || r.c, r.o, r.c); r.l = r.l > 0 ? Math.min(r.l, r.o, r.c) : Math.min(r.o, r.c);
    if (out.length && out[out.length - 1].d === r.d) out[out.length - 1] = r; else out.push(r);
  }
  return out;
}
export const index = (symbol = 'VNINDEX') => history(symbol, undefined, undefined, 1);
export const symbolInfo = (symbol) => getJSON(`${B}/symbols?symbol=${encodeURIComponent(symbol)}`);
