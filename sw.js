const CACHE_NAME = "gym-tracker-v1.4.6";
const ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./icon-maskable-512.png?v=1.4.6",
  "./manifest.json?v=1.4.6",
  "./icon-192.png?v=1.4.6",
  "./icon-512.png?v=1.4.6",
  "./apple-touch-icon.png?v=1.4.6",
  "./style.css?v=1.4.6",
  "./js/storage.js?v=1.4.6",
  "./js/charts.js?v=1.4.6",
  "./js/backup.js?v=1.4.6",
  "./js/calendar.js?v=1.4.6",
  "./js/timer.js?v=1.4.6",
  "./js/pyramid.js?v=1.4.6",
  "./js/rest-pause.js?v=1.4.6",
  "./js/free-workout.js?v=1.4.6",
  "./app.js?v=1.4.6",
  "./drive-sync.js?v=1.4.6",
  "./icons/avatar_barbell.png",
  "./icons/avatar_bolt.png",
  "./icons/avatar_owl.png",
  "./icons/avatar_run.png",
  "./icons/avatar_shield.png",
  "./icons/cal_both.png",
  "./icons/cal_note.png",
  "./icons/cal_weight.png",
  "./icons/cal_workout.png",
  "./icons/calendar.png",
  "./icons/charts.png",
  "./icons/free.png",
  "./icons/home.png",
  "./icons/new_plan.png",
  "./icons/options.png",
  "./icons/plans.png",
  "./icons/weight.png",
  "./icons/workout.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isCodeOrHtml =
    req.mode === "navigate" ||
    url.pathname.endsWith("/") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith(".js") ||
    url.pathname.endsWith(".css");

  if (isCodeOrHtml) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req))
  );
});
