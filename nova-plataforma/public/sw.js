/* Redações S.A. — online-first PWA. No user responses are put in Cache Storage. */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Never intercept API calls, mutations, uploads, RSC data, auth tokens or media.
  if (request.method !== "GET" || request.mode !== "navigate" ||
      new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).catch(() => new Response(
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#103442"><title>Sem conexão — Redações S.A.</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#103442;color:#f5f5f0;font-family:system-ui,sans-serif}main{max-width:340px;width:100%;border:1px solid #ffffff30;border-radius:24px;padding:28px}h1{font-size:24px;margin:0 0 12px}p{line-height:1.6}button{font:inherit;font-weight:650;background:#e7f5ef;color:#103442;border:0;border-radius:12px;padding:12px 18px;cursor:pointer}</style></head><body><main><h1>Você está sem conexão</h1><p>Conecte-se à internet para entrar na plataforma e sincronizar seus estudos.</p><button onclick="location.reload()">Tentar novamente</button></main></body></html>',
    {status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}}
  )));
});
