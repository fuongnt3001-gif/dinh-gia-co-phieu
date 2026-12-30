// fetch có thời gian chờ, thử lại và giới hạn số kết nối đồng thời để không gây tải cho máy chủ nguồn.
// Trình duyệt tự gửi User-Agent; tự đặt thêm sẽ khiến Safari hỏi quyền CORS trước và bị CafeF từ chối.
const HEADERS = { Accept: 'application/json, text/plain, */*', ...(typeof window === 'undefined' && { 'User-Agent': 'Mozilla/5.0 (compatible; dinh-gia-co-phieu/1.0)' }) };
const MAX = 6;
let active = 0;
const queue = [];
const acquire = () => new Promise((r) => (active < MAX ? (active++, r()) : queue.push(r)));
const release = () => { const n = queue.shift(); if (n) n(); else active--; };

export async function getJSON(url, { tries = 3, timeout = 25000 } = {}) {
  let err;
  for (let k = 0; k < tries; k++) {
    await acquire();
    try {
      const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(timeout) });
      if (r.status === 403 || r.status === 404) throw Object.assign(new Error(`${new URL(url).host} trả về ${r.status}`), { fatal: true });
      if (!r.ok) throw new Error(`${new URL(url).host} trả về ${r.status}`);
      return await r.json();
    } catch (e) { err = e; if (e.fatal) break; } finally { release(); }
    if (k < tries - 1) await new Promise((r) => setTimeout(r, 600 * 2 ** k));
  }
  throw err;
}
