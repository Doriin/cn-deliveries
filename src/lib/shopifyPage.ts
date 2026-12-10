const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A plain page for the merchant during the Shopify install, in Romanian and Russian. */
export function shopifyPage(ro: string, ru: string, status = 200): Response {
  const html = `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CN Deliveries</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f7f9;color:#0f172a}main{max-width:30rem;padding:2rem}b{color:#1d4ed8}p{margin:.5rem 0}.ru{color:#475569}</style></head>
<body><main><p><b>CN Deliveries</b></p><p>${esc(ro)}</p><p class="ru" lang="ru">${esc(ru)}</p></main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
