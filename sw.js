/* ==========================================================
   LifeOS - Service Worker (Premium: Offline Mode / PWA)

   NOTE: Service workers only register on HTTPS or on
   http://localhost - they will NOT register if you open
   index.html directly as a file:// path. To actually use
   offline mode, host this folder with a real web server
   (e.g. GitHub Pages, Netlify, or `npx serve` locally) and
   open it via http://localhost or https://.
========================================================== */

const CACHE_NAME = "lifeos-cache-v1";

const CORE_ASSETS = [
    "./index.html",
    "./css/style.css",
    "./css/animation.css",
    "./css/responsive.css",
    "./js/storage.js",
    "./js/theme.js",
    "./js/ai.js",
    "./js/tasks.js",
    "./js/habits.js",
    "./js/calendar.js",
    "./js/charts.js",
    "./js/study.js",
    "./js/wellness.js",
    "./js/dashboard.js",
    "./js/settings.js",
    "./js/memories.js",
    "./js/gamification.js",
    "./js/chat.js",
    "./js/ui.js",
    "./js/app.js",
    "./js/command-palette.js",
    "./js/analytics.js",
    "./js/supabase-config.js",
    "./js/supabase-auth.js",
    "./js/supabase-db.js",
    "./js/supabase-sync.js",
    "./js/supabase-realtime.js"
];

self.addEventListener("install", (event) => {

    event.waitUntil(

        caches.open(CACHE_NAME).then((cache) => {

            return cache.addAll(CORE_ASSETS);

        })

    );

    self.skipWaiting();

});

self.addEventListener("activate", (event) => {

    event.waitUntil(

        caches.keys().then((keys) => {

            return Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            );

        })

    );

    self.clients.claim();

});

/* Cache-first for same-origin GET requests, falling back to
   network, so the app still opens (with cached data) offline. */

self.addEventListener("fetch", (event) => {

    if (event.request.method !== "GET") return;

    const url = new URL(event.request.url);

    if (url.origin !== self.location.origin) return;

    event.respondWith(

        caches.match(event.request).then((cached) => {

            if (cached) return cached;

            return fetch(event.request).then((response) => {

                const clone = response.clone();

                caches.open(CACHE_NAME).then((cache) => {

                    cache.put(event.request, clone);

                });

                return response;

            }).catch(() => cached);

        })

    );

});
