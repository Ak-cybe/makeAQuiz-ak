const prefix = "makeaquiz-shell-";
const root = self.registration.scope;
const cacheName = prefix + "BUILD_ID";
self.addEventListener("install", (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const res = await fetch(root, { cache: "reload" });
      if (!res.ok) throw Error("Unable to cache quiz app");
      const html = await res.clone().text();
      const urls = [...html.matchAll(/(?:href|src)="([^"]+\.(?:js|css))"/g)]
        .map((m) => new URL(m[1], root))
        .filter((u) => u.href.startsWith(root));
      await cache.addAll(urls.map((u) => u.href));
      await cache.put(root, res);
    })(),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !url.href.startsWith(root)) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).catch(() => caches.match(root)));
  } else if (url.pathname.includes("/assets/")) {
    e.respondWith(
      caches.match(e.request).then((hit) => hit || fetch(e.request)),
    );
  }
});
