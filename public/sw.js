// KurPorc Campo · service worker.
//  · La app abre sin señal: la pantalla /campo se pide siempre a la red y, si no hay, se usa la última guardada.
//  · Los archivos de la app (_next/static) no cambian nunca: se guardan la primera vez.
//  · Los datos (API) NO pasan por acá: la app guarda en el celular lo necesario y manda las cargas pendientes sola.
//  · Avisos: muestra la notificación y al tocarla abre la app (si es del chat, en esa conversación).
const VERSION = "kp-campo-v5";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Pantalla de la app: red primero, si no hay señal la última guardada
  if (req.mode === "navigate" && url.pathname === "/campo") {
    e.respondWith((async () => {
      try {
        const r = await fetch(req);
        if (r.ok && !r.redirected) (await caches.open(VERSION)).put("/campo", r.clone());
        return r;
      } catch {
        return (await caches.match("/campo")) || new Response("<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'><body style='font-family:system-ui;padding:24px;color:#333'><h3>Sin señal</h3><p>Abrí KurPorc Campo una vez con señal para poder usarla sin conexión.</p></body>", { headers: { "Content-Type": "text/html; charset=utf-8" } });
      }
    })());
    return;
  }
  // Archivos de la app (llevan su versión en el nombre) e íconos: se guardan la primera vez
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/iconos/") || url.pathname === "/favicon.svg") {
    e.respondWith((async () => {
      const c = await caches.open(VERSION);
      const g = await c.match(req);
      if (g) return g;
      const r = await fetch(req);
      if (r.ok) c.put(req, r.clone());
      return r;
    })());
  }
});

self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "KurPorc Campo", {
    body: d.cuerpo || "",
    icon: "/iconos/kur-192.png",
    badge: "/iconos/kur-192.png",
    tag: d.etiqueta || undefined,
    data: { url: d.url || "/campo" },
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  const destino = (e.notification.data && e.notification.data.url) || "/campo";
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const v of ventanas) if (new URL(v.url).pathname.startsWith("/campo")) { v.postMessage({ tipo: "abrir", url: destino }); await v.focus(); return; }
    await self.clients.openWindow(destino);
  })());
});

// El navegador renovó la suscripción a los avisos: se manda la nueva al servidor para no perder avisos.
self.addEventListener("pushsubscriptionchange", e => {
  e.waitUntil((async () => {
    try {
      const { publica } = await (await fetch("/api/campo/avisos", { cache: "no-store", credentials: "include" })).json();
      const raw = atob((publica + "=".repeat((4 - (publica.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
      const clave = Uint8Array.from(raw, c => c.charCodeAt(0));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave });
      await fetch("/api/campo/avisos", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sub.toJSON()) });
    } catch { /* la app la vuelve a mandar al abrirse */ }
  })());
});
