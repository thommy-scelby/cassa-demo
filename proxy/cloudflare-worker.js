// Proxy per le API Klearly (produzione), da incollare in un Cloudflare Worker.
//
// - Aggiunge lui l'header X-Merchant-Token, letto dal segreto MERCHANT_TOKEN: il token non è mai
//   nella pagina web né nel repository. (Se il segreto manca, usa l'header inviato dal client.)
// - Accetta solo richieste dalla tua pagina (ALLOWED_ORIGINS) e solo gli endpoint usati dalla cassa.
// - Segreto facoltativo DEVICE_ID: se impostato, si possono creare pagamenti solo per quel POS
//   e l'elenco dei terminali non è esposto.
// L'Origin non è un'autenticazione (chi non usa un browser può falsificarla): per questo conviene impostare DEVICE_ID.

const UPSTREAM = "https://api.partner.klearly.eu";
const ALLOWED_ORIGINS = ["https://thommy-scelby.github.io"];

const ROUTES = [
  ["GET", /^\/terminals$/],
  ["POST", /^\/payments\/sessions$/],
  ["GET", /^\/payments\/sessions\/[^/]+$/],
  ["PUT", /^\/payments\/sessions\/abort\/[^/]+$/],
];

export default {
  async fetch(request, env = {}) {
    const origin = request.headers.get("Origin") ?? "";
    if (!ALLOWED_ORIGINS.includes(origin)) return new Response("Origin non consentita", { status: 403 });

    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "X-Merchant-Token, Content-Type, Accept",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    const reply = (body, status) => new Response(body, { status, headers: cors });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const url = new URL(request.url);
    if (!ROUTES.some(([m, re]) => m === request.method && re.test(url.pathname)))
      return reply("Endpoint non consentito", 404);

    const token = env.MERCHANT_TOKEN || request.headers.get("X-Merchant-Token");
    if (!token) return reply("Token del commerciante non configurato nel proxy", 401);

    let body;
    if (request.method !== "GET") {
      body = await request.text();
      if (env.DEVICE_ID && request.method === "POST") {
        let parsed = null;
        try { parsed = JSON.parse(body); } catch { /* corpo non valido */ }
        if (parsed?.deviceId !== env.DEVICE_ID) return reply("POS non consentito", 403);
      }
    } else if (env.DEVICE_ID && url.pathname === "/terminals") {
      return reply("Endpoint non consentito", 404);
    }

    const upstream = await fetch(UPSTREAM + url.pathname + url.search, {
      method: request.method,
      headers: { "X-Merchant-Token": token, "Content-Type": "application/json", Accept: "application/json" },
      body,
    });

    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json", ...cors },
    });
  },
};
