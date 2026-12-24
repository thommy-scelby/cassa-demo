import test from "node:test";
import assert from "node:assert/strict";
import worker from "../proxy/cloudflare-worker.js";

const ORIGIN = "https://thommy-scelby.github.io";

async function call(path, { method = "GET", origin = ORIGIN, headers = {}, body, env = {} } = {}) {
  const seen = {};
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    Object.assign(seen, { url, init });
    return new Response('{"ok":true}', { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    const h = { ...(origin ? { Origin: origin } : {}), ...headers };
    const res = await worker.fetch(new Request("https://p.workers.dev" + path, { method, headers: h, body }), env);
    return { res, seen };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("preflight CORS", async () => {
  const { res } = await call("/terminals", { method: "OPTIONS" });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
});

test("il token arriva dal segreto del proxy, non dal browser", async () => {
  const { res, seen } = await call("/terminals", { env: { MERCHANT_TOKEN: "segreto" } });
  assert.equal(res.status, 200);
  assert.equal(seen.url, "https://api.partner.klearly.eu/terminals");
  assert.equal(seen.init.headers["X-Merchant-Token"], "segreto");
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
});

test("senza segreto né header: 401", async () => {
  const { res } = await call("/terminals");
  assert.equal(res.status, 401);
});

test("origine e endpoint non consentiti", async () => {
  const env = { MERCHANT_TOKEN: "t" };
  assert.equal((await call("/terminals", { origin: "https://evil.it", env })).res.status, 403);
  assert.equal((await call("/terminals", { origin: null, env })).res.status, 403);
  assert.equal((await call("/transactions", { env })).res.status, 404); // non usato dalla cassa
  assert.equal((await call("/admin", { env })).res.status, 404);
});

test("POST pagamento inoltrato con il corpo originale", async () => {
  const body = JSON.stringify({ transactionType: "sale", amount: 1, deviceId: "D1" });
  const { res, seen } = await call("/payments/sessions", { method: "POST", body, env: { MERCHANT_TOKEN: "t" } });
  assert.equal(res.status, 200);
  assert.equal(seen.init.body, body);
});

test("DEVICE_ID: solo quel POS, e niente elenco terminali", async () => {
  const env = { MERCHANT_TOKEN: "t", DEVICE_ID: "D1" };
  const ok = JSON.stringify({ transactionType: "sale", amount: 1, deviceId: "D1" });
  const ko = JSON.stringify({ transactionType: "sale", amount: 1, deviceId: "ALTRO" });
  assert.equal((await call("/payments/sessions", { method: "POST", body: ok, env })).res.status, 200);
  assert.equal((await call("/payments/sessions", { method: "POST", body: ko, env })).res.status, 403);
  assert.equal((await call("/payments/sessions", { method: "POST", body: "non json", env })).res.status, 403);
  assert.equal((await call("/terminals", { env })).res.status, 404);
});
