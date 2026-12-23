const scope = self.registration.scope;
const prefix = `speak30:${scope}:`;
const version = prefix + '1';
const files = ['index.html', 'app.js', 'style.css', 'lessons.json', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png'];
for (let day = 1; day <= 30; day++) {
  for (const part of ['listening', 'question', 'answer']) files.push(`audio/${day}-${part}.wav`);
}
const urls = files.map(file => new URL(file, scope).href);

// Activate only after the complete course has been saved. Keep the prior
// worker running for open tabs while a new version installs.
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(version);
  try {
    for (let i = 0; i < urls.length; i += 6) {
      await Promise.all(urls.slice(i, i+6).map(async url => {
        const response = await fetch(url, { cache: 'reload' });
        const type = response.headers.get('Content-Type') || '';
        if (!response.ok || (!url.endsWith('.html') && type.includes('text/html'))) {
          throw new Error(`Invalid asset: ${url}`);
        }
        await cache.put(url, response);
      }));
    }
  } catch (err) {
    await caches.delete(version);
    throw err;
  }
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

// Readiness is checked against stored assets, not just navigator.onLine.
self.addEventListener('message', event => {
  if (event.data !== 'check') return;
  event.waitUntil((async () => {
    const cache = await caches.open(version);
    const stored = new Set((await cache.keys()).map(r => r.url));
    const missing = urls.filter(url => !stored.has(url));
    try {
      if (missing.length) await cache.addAll(missing);
      event.ports[0].postMessage(true);
    } catch { event.ports[0].postMessage(false); }
  })());
});

// WebKit asks even small audio files for byte ranges, including bytes=0-1.
async function ranged(response, range) {
  const bytes = await response.arrayBuffer();
  const size = bytes.byteLength;
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(range) || [];
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(size - 1, Number(to)) : size - 1;
  if (!(start >= 0 && start <= end)) {
    return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${size}`}});
  }
  return new Response(bytes.slice(start, end + 1), {status: 206, headers: {
    'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes',
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end-start+1)
  }});
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const path = req.url.split('?')[0];
  const url = path === scope ? urls[0] : path;
  if (!urls.includes(url)) return;
  event.respondWith((async () => {
    const cached = await (await caches.open(version)).match(url);
    if (!cached) return fetch(req);
    const range = req.headers.get('range');
    return range && url.endsWith('.wav') ? ranged(cached, range) : cached;
  })());
});
