// T37 tiger tracker - zero-dependency Node server (Node 18+).
// Run:  node server.js        (PORT=8080 HOST=0.0.0.0 by default)
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data', 'sightings.json');
const NEWS_QUERY = process.env.NEWS_QUERY || 'T37 tiger Vandalur';
const NEWS_TTL_MS = 5 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon'
};

let newsCache = { at: 0, items: [], error: null };

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').trim();

const tag = (block, name) => {
  const m = block.match(new RegExp('<' + name + '[^>]*>([\\s\\S]*?)</' + name + '>'));
  return m ? decode(m[1]) : '';
};

async function refreshNews() {
  const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(NEWS_QUERY) +
    '&hl=en-IN&gl=IN&ceid=IN:en';
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 t37-tracker' }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('news HTTP ' + res.status);
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const b = m[1];
    return { title: tag(b, 'title'), link: tag(b, 'link'), published: tag(b, 'pubDate'), source: tag(b, 'source') };
  }).filter((i) => i.title && i.link)
    .sort((a, b) => new Date(b.published) - new Date(a.published))
    .slice(0, 25);
  newsCache = { at: Date.now(), items, error: null };
}

async function getNews() {
  if (Date.now() - newsCache.at > NEWS_TTL_MS) {
    try { await refreshNews(); }
    catch (e) { newsCache.error = String(e.message || e); newsCache.at = Date.now() - NEWS_TTL_MS + 30000; }
  }
  return { updated: newsCache.at, items: newsCache.items, error: newsCache.error };
}

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/sightings') {
      return send(res, 200, fs.readFileSync(DATA, 'utf8')); // re-read each request: edit the file, no restart needed
    }
    if (url.pathname === '/api/news') return send(res, 200, await getNews());

    let rel = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, 'Not found', 'text/plain');
      send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
    });
  } catch (e) {
    send(res, 500, { error: String(e.message || e) });
  }
}).listen(PORT, HOST, () => {
  console.log(`T37 tracker running -> http://localhost:${PORT}`);
  const nets = require('os').networkInterfaces();
  for (const list of Object.values(nets)) for (const n of list || [])
    if (n.family === 'IPv4' && !n.internal) console.log(`  on your network   -> http://${n.address}:${PORT}`);
});
