const CACHE_NAME = 'basujindal-v4';
const STATIC_CACHE = 'static-v17';
const CDN_CACHE = 'cdn-v1';
const BLOG_CACHE = 'blog-v1';
const AUTH_QUERY_KEYS = ['auth', 'is_owner', 'user_name', 'user_avatar', 'error'];

// Core static assets to pre-cache on install
const PRECACHE_URLS = [
  '/css/main.css',
  '/js/theme-init.js',
  '/js/config.js',
  '/js/components.js',
  '/js/main.js',
  '/js/post.js',
  '/js/blog-list.js',
  '/images/icon-192.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  const currentCaches = [CACHE_NAME, STATIC_CACHE, CDN_CACHE, BLOG_CACHE];
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(
        names.filter(name => !currentCaches.includes(name)).map(name => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (url.hostname === 'server.basujindal.me') return;

  // Pinned CDN resources - cache-first
  if (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com' ||
      url.hostname === 'cdnjs.cloudflare.com') {
    event.respondWith(cacheFirst(request, CDN_CACHE, event));
    return;
  }

  // Only cache same-origin assets below so third-party images/tiles/scripts never bloat cache
  if (url.origin !== self.location.origin) return;

  // Blog markdown files - stale-while-revalidate
  if (/\/(blog-posts|drafts)\/.*\.md$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, BLOG_CACHE, event));
    return;
  }

  // Same-origin CSS and JS - network-first so updates apply immediately on reload
  if (/\.(css|js)$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, STATIC_CACHE, event));
    return;
  }

  // Same-origin media and font assets - stale-while-revalidate
  if (/\.(png|jpg|jpeg|webp|gif|svg|ico|woff2?|mp3)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, event));
    return;
  }

  // Same-origin HTML pages - skip caching auth callback URLs, network-first otherwise
  if (request.headers.get('accept')?.includes('text/html')) {
    if (AUTH_QUERY_KEYS.some(k => url.searchParams.has(k))) return;
    event.respondWith(networkFirst(request, CACHE_NAME, event));
    return;
  }
});

async function cacheFirst(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      event.waitUntil(cache.put(request, response.clone()));
    }
    return response;
  } catch {
    return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

async function staleWhileRevalidate(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const fetchPromise = fetch(request).then(response => {
    if (response.ok) {
      return cache.put(request, response.clone()).then(() => response);
    }
    return response;
  }).catch(() => cached || new Response('Offline', { status: 503, statusText: 'Service Unavailable' }));

  if (cached) {
    event.waitUntil(fetchPromise);
    return cached;
  }
  return fetchPromise;
}

async function networkFirst(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      event.waitUntil(cache.put(request, response.clone()));
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    return cached || new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
  }
}

// ===== Web Push: Thoughts owner notifications + Hacker News alerts =====

self.addEventListener('push', event => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data && event.data.text() };
  }

  const isThoughts = data.type === 'thoughts';
  const title = data.title || (isThoughts ? 'New activity on basujindal.me' : 'Hacker News');
  const options = {
    body: data.body || '',
    icon: '/images/icon-192.png',
    badge: '/images/icon-192.png',
    tag: data.tag || (isThoughts ? 'thoughts-notification' : 'hn-notification'),
    renotify: true,
    data: {
      type: data.type || 'hn',
      url: data.url || (isThoughts ? '/thoughts/' : (data.hn_url || 'https://news.ycombinator.com/')),
      hn_url: data.hn_url || 'https://news.ycombinator.com/',
    },
  };

  if (!isThoughts) {
    options.actions = [
      { action: 'open', title: 'Read article' },
      { action: 'comments', title: 'HN comments' },
    ];
  }

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const d = event.notification.data || {};
  const isThoughts = d.type === 'thoughts';
  const fallback = isThoughts ? '/thoughts/' : 'https://news.ycombinator.com/';
  const rawTarget = (!isThoughts && event.action === 'comments')
    ? (d.hn_url || d.url || fallback)
    : (d.url || fallback);

  // Enforce http(s) protocol and same-origin for Thoughts alerts before opening window
  let targetUrl = new URL(fallback, self.location.origin).href;
  try {
    const parsed = new URL(rawTarget, self.location.origin);
    const okProto = parsed.protocol === 'https:' || parsed.protocol === 'http:';
    if (okProto && (!isThoughts || parsed.origin === self.location.origin)) {
      targetUrl = parsed.href;
    }
  } catch {}

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windowClients => {
      for (const client of windowClients) {
        if (client.url === targetUrl && 'focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
