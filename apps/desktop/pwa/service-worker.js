const VERSION = "__PARROT_VERSION__";
const PRECACHE = __PARROT_PRECACHE__;
const CACHE = `parrot-${VERSION}`;
const SHELL = "/";

const NOISE_CACHE = "noise-deepfilternet3-v3";
const NOISE_PREFIX = "/deepfilternet3/v3/";

const cacheable = (pathname) => pathname.startsWith("/assets/") || pathname.startsWith("/icons/") || pathname.startsWith("/ui-sounds/") || PRECACHE.includes(pathname);

const noiseAsset = async (event) => {
  const cache = await caches.open(NOISE_CACHE);
  const cached = await cache.match(event.request, { ignoreVary: true });
  if (cached) return cached;
  const fresh = await fetch(event.request);
  if (fresh.status === 200) event.waitUntil(cache.put(event.request, fresh.clone()).catch(() => undefined));
  return fresh;
};

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith("parrot-") && name !== CACHE).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skipWaiting") self.skipWaiting();
  if (event.data === "precache") event.ports[0]?.postMessage(PRECACHE);
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          if (fresh.ok && url.pathname === SHELL) {
            const cache = await caches.open(CACHE);
            await cache.put(SHELL, fresh.clone());
          }
          return fresh;
        } catch (error) {
          const cached = await caches.match(SHELL);
          if (cached) return cached;
          throw error;
        }
      })(),
    );
    return;
  }

  if (url.pathname.startsWith(NOISE_PREFIX)) {
    event.respondWith(noiseAsset(event));
    return;
  }

  if (!cacheable(url.pathname)) return;

  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const fresh = await fetch(request);
      if (fresh.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, fresh.clone());
      }
      return fresh;
    })(),
  );
});
