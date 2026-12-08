// Service worker: guarda los archivos de la app para que abra aunque no haya internet.
// Estrategia: primero intenta bajar la versión nueva; si no hay conexión, usa la guardada.
// Cada vez que cambies archivos de la app, subí el número de VERSION.
const VERSION = "orden-v4";
const ARCHIVOS = [
  "./",
  "index.html",
  "estilos.css",
  "app.js",
  "config.js",
  "supabase.js",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(claves =>
      Promise.all(claves.filter(k => k !== VERSION).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  // Los pedidos a Supabase (otro dominio) pasan directo, sin guardarse
  if (new URL(req.url).origin !== self.location.origin) return;

  e.respondWith(
    fetch(req)
      .then(resp => {
        const copia = resp.clone();
        caches.open(VERSION).then(c => c.put(req, copia));
        return resp;
      })
      .catch(() => caches.match(req).then(r => r || caches.match("index.html")))
  );
});
