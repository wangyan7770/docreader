/* DocReader service worker：缓存应用外壳，离线可用。
   书籍数据本身存在 IndexedDB，不经过 SW。 */
const CACHE = "docreader-v1";

self.addEventListener("install", (e) => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // SW 本身、开发/API 类请求走网络
  if (
    url.pathname.endsWith("/sw.js") ||
    url.pathname.startsWith("/_next/webpack") ||
    url.pathname.startsWith("/api/")
  )
    return;

  // 页面导航：网络优先，保证发版后立刻拿到新页面；离线时回退缓存
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(e.request);
          const root = await caches.match(self.registration.scope);
          return cached || root || Response.error();
        })
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetched = fetch(e.request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetched;
    })
  );
});
