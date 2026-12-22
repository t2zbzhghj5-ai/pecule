/* Pécule : fonctionnement hors connexion. Les données ne passent jamais par ici (elles sont dans le stockage de l'appareil). */
const CACHE = "pecule-v138";
/* L'app est découpée en plusieurs fichiers (js/ et css/), demandés avec ?v=<version> : une nouvelle version a de nouvelles adresses,
   jamais un mélange d'ancien et de nouveau code. Ajouter ici tout nouveau fichier de js/. */
const V = CACHE.slice(CACHE.lastIndexOf("v") + 1);
const JS = ["saisie", "partage", "donnees", "calculs", "composants", "accueil", "operations", "capture", "budgets", "reglages", "app"];
const SHELL = ["./", "./index.html", "./vendor/htm-preact.js", "./manifest.webmanifest", "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png",
  "./css/pecule.css?v=" + V, ...JS.map(f => "./js/" + f + ".js?v=" + V)];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET") return;
  const url = new URL(r.url);
  if (url.origin === location.origin && url.pathname.endsWith("/sw.js")) return; /* vérification de version : toujours le réseau, jamais le cache */
  if (r.mode === "navigate") { /* page : réseau d'abord (en revalidant le cache du navigateur) pour recevoir les mises à jour, sinon la copie locale */
    e.respondWith(fetch(r.url, {cache: "no-cache", credentials: "same-origin"}).then(res => { const c = res.clone(); caches.open(CACHE).then(x => x.put("./index.html", c)); return res; }).catch(() => caches.match("./index.html")));
    return;
  }
  if (url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok || res.type === "opaque") { const c = res.clone(); caches.open(CACHE).then(x => x.put(r, c)); } return res; })));
  }
});
