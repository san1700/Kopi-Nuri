const CACHE_NAME = "kopi-nuri-v2";
const SHELL_URLS = [
  "/member/login",
  "/manifest.json",
];

// Install: cache public shell only (never cache authenticated /member/* pages)
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(SHELL_URLS).catch(() => {
        // Silently fail for pages that may not be pre-renderable
      })
    )
  );
  self.skipWaiting();
});

// Activate: clean old caches including legacy kopi-nuri-v1
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

// Allow client pages to purge member cache on logout
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_MEMBER_CACHE") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

// Fetch: never store authenticated /member HTML/data in Cache Storage
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET, non-same-origin, and API/Next.js internal requests
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/_next/")
  ) {
    return;
  }

  // Authenticated /member routes (other than public /member/login) bypass Cache Storage
  if (url.pathname.startsWith("/member")) {
    if (url.pathname === "/member/login") {
      event.respondWith(
        fetch(request)
          .then((response) => {
            const cc = (response.headers.get("cache-control") || "").toLowerCase();
            if (response.ok && !cc.includes("no-store") && !cc.includes("private")) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => caches.match(request))
      );
    }
    return;
  }

  // Cache-first for static public assets only
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request))
  );
});

