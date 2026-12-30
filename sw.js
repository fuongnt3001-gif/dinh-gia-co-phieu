// Giữ sẵn vỏ app trên máy để mở được khi mất mạng. Dữ liệu cổ phiếu luôn đi thẳng tới VNDirect và CafeF, không lưu ở đây.
const CACHE = 'dgcp-5';
const SHELL = [
  './', 'manifest.webmanifest', 'icons/vplus.svg', 'icons/vplus-180.png', 'icons/vplus-192.png', 'icons/vplus-512.png',
  'data/calibration.json', 'data/peers.json', 'data/symbols.json',
  'lib/advice.js', 'lib/analyze.js', 'lib/assemble.js', 'lib/fundamentals.js', 'lib/indicators.js', 'lib/live.js', 'lib/market.js', 'lib/signals.js', 'lib/util.js', 'lib/valuation.js',
  'providers/cafef.js', 'providers/http.js', 'providers/vndirect.js',
];
const FONTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// GitHub Pages cho trình duyệt giữ tệp 10 phút. Phải bỏ qua bản đệm đó, nếu không bản app mới sẽ lưu lại tệp cũ.
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));

const keep = async (req, res) => { if (res.ok && !res.redirected) await (await caches.open(CACHE)).put(req, res.clone()); return res; };
// Ưu tiên bản mới trên mạng để app tự cập nhật; mạng lỗi hoặc quá chậm thì dùng bản đã lưu.
async function shell(req) {
  const key = req.mode === 'navigate' ? './' : req, saved = () => caches.match(key, { ignoreSearch: true });
  const net = fetch(req, { cache: 'no-cache' }).then((r) => keep(key, r));
  net.catch(() => {});
  const slow = new Promise((r) => setTimeout(r, 4000)).then(saved);
  try { return (await Promise.race([net, slow])) || (await net); } catch { return (await saved()) || Response.error(); }
}
const font = async (req) => (await caches.match(req)) || keep(req, await fetch(req));

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === self.location.origin) e.respondWith(shell(e.request));
  else if (FONTS.includes(u.hostname)) e.respondWith(font(e.request));
});
