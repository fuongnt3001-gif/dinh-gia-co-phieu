// Lấy dữ liệu trực tiếp và phân tích một mã. Dùng chung cho máy chủ cục bộ (Node) và trình duyệt trên điện thoại.
import * as V from '../providers/vndirect.js';
import * as C from '../providers/cafef.js';
import { computeAll } from './indicators.js';
import { analyze } from './analyze.js';

const MIN = 60e3, HOUR = 3600e3;

/** @param d {peers, calib, symbols} nội dung ba tệp trong data/ */
export function createLive({ peers, calib, symbols }) {
  const cache = new Map();
  const cached = async (key, ttl, fn) => {
    const c = cache.get(key);
    if (c && Date.now() - c.t < ttl) return c.v;
    const v = fn();
    cache.set(key, { t: Date.now(), v });
    try { return await v; } catch (e) { cache.delete(key); throw e; }
  };
  return async (symbol) => {
    const meta = symbols.find((x) => x[0] === symbol), none = () => Object.assign(new Error(`Không tìm thấy mã ${symbol} trên bảng giá.`), { status: 404 });
    if (!meta && !(await cached('p' + symbol, MIN, () => V.history(symbol))).length) throw none();
    const [prices, statements, events, summary, board, vni, info] = await Promise.all([
      cached('p' + symbol, MIN, () => V.history(symbol)),
      cached('s' + symbol, 6 * HOUR, () => C.statements(symbol)),
      cached('e' + symbol, 6 * HOUR, async () => C.parseEvents(await C.eventsRaw(symbol))),
      cached('m' + symbol, HOUR, async () => C.parseSummary(await C.summaryRaw(symbol))),
      cached('b' + symbol, 20e3, () => C.board(symbol).catch(() => null)),
      cached('VNINDEX', MIN, () => V.index()),
      meta ? null : cached('i' + symbol, HOUR, () => V.symbolInfo(symbol)),
    ]);
    if (!prices.length) throw none();
    const raw = structuredClone({ symbol, name: meta?.[1] || info?.description || symbol, industry: meta?.[2] || 'Khác', exchange: meta ? (meta[3] === 'U' ? 'UPCOM' : 'HOSE') : info?.['exchange-listed'] || 'HOSE', prices, statements, events, summary });
    return { ...analyze(raw, { vni, vInd: computeAll(vni), peers: peers.table, calib, board }), live: true, fetchedAt: new Date().toISOString() };
  };
}

/** Lỗi mạng của fetch có câu chữ khác nhau ở từng nền tảng (Node, Safari, Chrome). */
export const isNetworkError = (e) => e?.name === 'TimeoutError' || e?.name === 'AbortError' || /fetch failed|failed to fetch|load failed|network|timeout|trả về \d/i.test(String(e?.message));
