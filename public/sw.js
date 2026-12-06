// KurPorc Campo · service worker mínimo: hace la app instalable. No guarda páginas ni datos en caché
// (todo va siempre a la red, así nunca se ve información vieja). La carga sin señal llega en la etapa 2.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
