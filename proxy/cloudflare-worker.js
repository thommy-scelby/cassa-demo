// Proxy CORS per le API Klearly (produzione). Da incollare in un Cloudflare Worker.
// - Non salva né registra nulla: inoltra la richiesta e passa l'header X-Merchant-Token così com'è.
// - Accetta solo richieste dalla tua pagina (ALLOWED_ORIGINS) e solo gli endpoint usati dalla cassa.

const UPSTREAM = "https://api.partner.klearly.eu";
const ALLOWED_ORIGINS = ["https://thommy-scelby.github.io"];

const ROUTES = [
  ["GET", /^\/terminals$/],
  ["POST", /^\/payments\/sessions$/],
  ["GET", /^\/payments\/sessions\/[^/]+$/],
  ["PUT", /^\/payments\/sessions\/abort\/[^/]+$/],
  ["GET", /^\/transactions$/],
];

export default {
  async fetch(request) {
    const origin = request.headers.get("Origin") ?? "";
    if (!ALLOWED_ORIGINS.includes(origin)) return new Response("Origin non consentita", { status: 403 });

    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "X-Merchant-Token, Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    if (!ROUTES.some(([m, re]) => m === request.method && re.test(url.pathname)))
      return new Response("Endpoint non consentito", { status: 404, headers: cors });

    const token = request.headers.get("X-Merchant-Token");
    if (!token) return new Response("X-Merchant-Token mancante", { status: 401, headers: cors });

    const upstream = await fetch(UPSTREAM + url.pathname + url.search, {
      method: request.method,
      headers: { "X-Merchant-Token": token, "Content-Type": "application/json" },
      body: request.method === "GET" ? undefined : await request.text(),
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", ...cors },
    });
  },
};
