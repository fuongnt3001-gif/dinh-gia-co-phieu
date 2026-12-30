// Làm mới dữ liệu chung sau mỗi phiên: danh sách mã (data/symbols.json) và bội số P/E, P/B trung vị của từng ngành (data/peers.json).
// Giá và báo cáo của từng mã thì app tự lấy lúc tra. Dùng: node scripts/daily.mjs [tệp-đệm.json.gz]
// Mỗi ngày chỉ tải lại báo cáo của 1/5 số mã để không gây tải cho CafeF; phần còn lại lấy từ tệp đệm.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, gunzipSync } from 'node:zlib';
import * as V from '../providers/vndirect.js';
import * as C from '../providers/cafef.js';
import { assemble } from '../lib/assemble.js';
import { multipleSeries, peerTable } from '../lib/market.js';

const DAY = 864e5, YEAR = 400;

/** Bội số hiện tại của một mã, tính đúng như lúc app định giá. */
export function multiplesOf(x, base, prices) {
  if (!prices.length || !base?.statements || base.statements.quarters.length < 5 || !(base.summary?.shares > 0)) return null;
  const co = assemble(structuredClone({ ...x, prices, ...base })), m = multipleSeries(co, [prices.at(-1).d])[0];
  return { industry: co.industry, last: prices.at(-1).d, pe: m?.pe, pb: m?.pb };
}

/** Lý do không được dùng dữ liệu mới, hoặc null nếu ổn. Dữ liệu nguồn lỗi thì thà giữ bản hôm trước. */
export function reject({ list, table, done, tried }, old) {
  if (list.length < 0.9 * old.symbols.length) return `danh sách chỉ còn ${list.length} mã, hôm trước ${old.symbols.length}`;
  if (done < 0.9 * tried) return `chỉ tải được ${done}/${tried} mã`;
  for (const k of ['_all', 'U:_all']) for (const f of ['pe', 'pb']) {
    const a = table[k]?.[f], b = old.peers.table[k]?.[f];
    if (!(a > 0) || (b > 0 && Math.abs(Math.log(a / b)) > Math.log(1.5))) return `${f} của ${k} đổi từ ${b} thành ${a}`;
  }
  return null;
}

/** Mã cần tải lại báo cáo: mọi mã chưa có, cộng 1/5 số mã có bản cũ nhất. */
export function stale(list, cache) {
  const none = list.filter((x) => !cache[x.symbol]), have = list.filter((x) => cache[x.symbol]).sort((a, b) => cache[a.symbol].t - cache[b.symbol].t);
  return new Set([...none, ...have.slice(0, Math.ceil(list.length / 5))].map((x) => x.symbol));
}

async function main(file) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data'), read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const old = { peers: read('peers.json'), symbols: read('symbols.json') }, today = (await V.index()).at(-1).d;
  if (today <= old.peers.date && !process.env.FORCE) return console.log(`Không có phiên mới sau ${old.peers.date}, giữ nguyên dữ liệu.`);
  const cache = file && fs.existsSync(file) ? JSON.parse(gunzipSync(fs.readFileSync(file))) : {}, list = await C.listing(), need = stale(list, cache), now = Date.now(), from = Math.floor((now - YEAR * DAY) / 1000);
  console.log(`Phiên ${today}: ${list.length} mã, tải lại báo cáo của ${need.size} mã.`);
  const out = {}, bad = []; let n = 0;
  const one = async (x) => {
    const s = x.symbol;
    try {
      const prices = await V.history(s, from);
      if (prices.length && need.has(s)) {
        const [statements, ev, su] = await Promise.all([C.statements(s, today), C.eventsRaw(s), C.summaryRaw(s)]);
        cache[s] = { t: now, statements, events: C.parseEvents(ev), summary: C.parseSummary(su) };
      }
      const { t, ...base } = cache[s] || {};
      out[s] = multiplesOf(x, base, prices);
    } catch (e) { bad.push(`${s}: ${e.message}`); } finally { if (++n % 300 === 0) console.log(`${n}/${list.length}`); }
  };
  const it = list[Symbol.iterator]();
  await Promise.all(Array.from({ length: 5 }, async () => { for (const x of it) await one(x); }));
  if (file) { for (const s of Object.keys(cache)) if (!list.some((x) => x.symbol === s)) delete cache[s]; fs.writeFileSync(file, gzipSync(JSON.stringify(cache))); }
  const rows = list.filter((x) => out[x.symbol] && (new Date(today) - new Date(out[x.symbol].last)) / DAY < 10).map((x) => ({ exchange: x.exchange, ...out[x.symbol] }));
  const table = peerTable(rows), was = Object.fromEntries(old.symbols.map((x) => [x[0], x[2]]));
  console.log(`Tính được bội số của ${rows.length} mã. Lỗi: ${bad.length}`, bad.slice(0, 10));
  const why = reject({ list, table, done: n - bad.length, tried: n }, old);
  if (why) { console.error(`Dữ liệu nguồn bất thường (${why}), giữ bản ngày ${old.peers.date}.`); process.exitCode = 1; return; }
  fs.writeFileSync(path.join(root, 'peers.json'), JSON.stringify({ date: today, table }));
  fs.writeFileSync(path.join(root, 'symbols.json'), JSON.stringify(list.map((x) => [x.symbol, x.name, out[x.symbol]?.industry || was[x.symbol] || x.industry, ...(x.exchange === 'UPCOM' ? ['U'] : [])])));
  const names = new Set(old.symbols.map((x) => x[0])), add = list.filter((x) => !names.has(x.symbol)).map((x) => x.symbol);
  console.log(`Đã cập nhật tới phiên ${today}.${add.length ? ' Mã mới: ' + add.join(', ') : ''}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2]);
