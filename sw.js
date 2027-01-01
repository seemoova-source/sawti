/* صوتي — خدمة الحفظ بدون إنترنت + تشغيل المحرك على أكثر من مسار */
const V = "sawti-v2";
const SHELL = [
  "index.html",
  "fonts/cairo-arabic.woff2",
  "models/tinyasr-relaxed.wasm",
  "models/tinyasr.wasm",
  "models/silero_vad.onnx.gz",
  "models/tinypar.tpar.gz"
];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(V);
    await Promise.all(SHELL.map(u =>
      fetch(u, { cache: "reload" }).then(r => (r && r.ok ? c.put(u, r) : null)).catch(() => null)
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== V).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isolate(res) {
  const h = new Headers(res.headers);
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Embedder-Policy", "require-corp");
  h.set("Cross-Origin-Resource-Policy", "cross-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const isDoc = req.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");

  e.respondWith((async () => {
    const c = await caches.open(V);

    if (isDoc) {
      try {
        const r = await fetch(req.url, { cache: "reload" });
        if (r && r.ok) await c.put("index.html", r.clone());
        return isolate(r);
      } catch (err) {
        const hit = await c.match("index.html");
        if (hit) return isolate(hit);
        throw err;
      }
    }

    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) {
      if (!/\/models\//.test(url.pathname)) {
        fetch(req).then(async r => { if (r && r.ok) await c.put(req, r.clone()); }).catch(() => {});
      }
      return isolate(hit);
    }

    const r = await fetch(req);
    if (r && r.ok && /\.(wasm|woff2|gz|part\d\d)$/.test(url.pathname)) {
      try { await c.put(req, r.clone()); } catch (err) {}
    }
    return isolate(r);
  })());
});
