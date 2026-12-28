import test from "node:test";
import assert from "node:assert/strict";
import { KlearlyPos, DEFAULT_PROXY_URL, KLEARLY_API_URL, normalizeStatus, extractTerminals } from "../js/klearly-client.js";

const settings = { merchantToken: "tok_secret", terminalId: "DEV-1" };

// fetch finto: risponde in sequenza e registra le chiamate
function mockFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, ...init });
    const r = responses.shift() ?? { status: 200, body: {} };
    if (r.throw) throw new TypeError("Failed to fetch");
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => JSON.stringify(r.body) };
  };
  return { fn, calls };
}
const mk = (responses, opts = {}) => {
  const m = mockFetch(responses);
  const pos = new KlearlyPos({ getSettings: () => settings, fetchImpl: m.fn, pollMs: 1, ...opts });
  return { pos, calls: m.calls };
};
const req = { transactionId: "T1", amountCents: 1250 };

test("pagamento riuscito: header, body, polling fino a Successful", async () => {
  const { pos, calls } = mk([
    { status: 200, body: { paymentId: "P1" } },
    { status: 200, body: { paymentId: "P1", status: "Initiated" } },
    { status: 200, body: { paymentId: "P1", status: "Processing" } },
    { status: 200, body: { paymentId: "P1", status: "Successful" } },
  ]);
  const events = [];
  const res = await pos.purchase(req, (e) => events.push(e.stage));
  assert.equal(res.result, "APPROVED");
  assert.equal(res.paymentId, "P1");
  assert.deepEqual(events, ["WAIT_CARD", "WAIT_CARD", "READING"]);

  assert.equal(calls[0].url, DEFAULT_PROXY_URL + "/payments/sessions");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(calls[0].body), { transactionType: "sale", amount: 1250, deviceId: "DEV-1" });
  for (const c of calls) assert.equal(c.headers["X-Merchant-Token"], "tok_secret");
  assert.equal(calls[1].url, DEFAULT_PROXY_URL + "/payments/sessions/P1");
});

test("di default le chiamate passano dal proxy, che inoltra alla produzione", () => {
  assert.equal(DEFAULT_PROXY_URL, "https://klearly-proxy.scethomas25.workers.dev");
  assert.equal(KLEARLY_API_URL, "https://api.partner.klearly.eu");
});

test("stati finali negativi", async () => {
  for (const [status, result] of [["Failed", "DECLINED"], ["Aborted", "ABORTED"], ["FailedInitiating", "ERROR"], ["FailedAborting", "ERROR"]]) {
    const { pos } = mk([{ status: 200, body: { paymentId: "P" } }, { status: 200, body: { status } }]);
    assert.equal((await pos.purchase(req)).result, result, status);
  }
});

test("mancia e sconto vanno nel body solo se positivi", async () => {
  const { pos, calls } = mk([{ status: 200, body: { paymentId: "P" } }, { status: 200, body: { status: "Successful" } }]);
  await pos.purchase({ ...req, tipCents: 100, discountCents: 0 });
  assert.deepEqual(JSON.parse(calls[0].body), { transactionType: "sale", amount: 1250, deviceId: "DEV-1", tip: 100 });
});

test("storno = Refund sullo stesso endpoint", async () => {
  const { pos, calls } = mk([{ status: 200, body: { paymentId: "R1" } }, { status: 200, body: { status: "Successful" } }]);
  const res = await pos.void({ ...req, originalSaleId: "SALE-1" });
  assert.equal(res.command, "VOID");
  assert.equal(res.result, "APPROVED");
  const b = JSON.parse(calls[0].body);
  assert.equal(b.transactionType, "refund");
  assert.equal(b.originalSaleId, "SALE-1");
  assert.equal(b.amount, req.amountCents);
});

test("storno senza originalSaleId: errore e nessuna chiamata", async () => {
  const { pos, calls } = mk([]);
  const res = await pos.void(req);
  assert.equal(res.result, "ERROR");
  assert.equal(calls.length, 0);
});

test("annullo durante il polling: PUT abort e stato Aborted", async () => {
  const { pos, calls } = mk([
    { status: 200, body: { paymentId: "P9" } },
    { status: 200, body: { status: "Processing" } },
    { status: 200, body: {} }, // risposta all'abort
    { status: 200, body: { status: "Aborted" } },
  ], { pollMs: 20 });
  const p = pos.purchase(req);
  setTimeout(() => pos.abort(), 10);
  const res = await p;
  assert.equal(res.result, "ABORTED");
  assert.ok(calls.some((c) => c.method === "PUT" && c.url.endsWith("/payments/sessions/abort/P9")));
});

test("errori: token non valido, rete/CORS, terminale mancante, importo", async () => {
  let r = await mk([{ status: 401, body: {} }]).pos.purchase(req);
  assert.equal(r.result, "ERROR");
  assert.match(r.message, /Token del commerciante/);

  r = await mk([{ throw: true }]).pos.purchase(req);
  assert.match(r.message, /proxy Klearly/);
  const direct = new KlearlyPos({ getSettings: () => settings, fetchImpl: mockFetch([{ throw: true }]).fn, baseUrl: KLEARLY_API_URL });
  assert.match((await direct.purchase(req)).message, /CORS/);

  const noTerm = new KlearlyPos({ getSettings: () => ({ merchantToken: "t", terminalId: "" }), fetchImpl: mockFetch([]).fn });
  assert.match((await noTerm.purchase(req)).message, /Terminal ID/);

  assert.equal((await mk([]).pos.purchase({ ...req, amountCents: 0 })).result, "ERROR");
});

test("timeout: tenta l'annullo e segnala esito non confermato", async () => {
  const stuck = Array.from({ length: 200 }, () => ({ status: 200, body: { status: "Processing" } }));
  const { pos, calls } = mk([{ status: 200, body: { paymentId: "PT" } }, ...stuck], { timeoutMs: 5, pollMs: 2 });
  const orig = Date.now;
  let t = orig();
  Date.now = () => (t += 8); // accelera il tempo
  try {
    const res = await pos.purchase(req);
    assert.equal(res.result, "TIMEOUT");
    assert.ok(calls.some((c) => c.method === "PUT"));
  } finally {
    Date.now = orig;
  }
});

test("elenco terminali e status", async () => {
  const { pos, calls } = mk([{ status: 200, body: [{ deviceId: "DEV-1" }, { deviceId: "DEV-2" }] }]);
  const { terminals: list } = await pos.listTerminals();
  assert.equal(list.length, 2);
  assert.equal(calls[0].method, "GET");

  const st = await mk([{ status: 200, body: [{ deviceId: "DEV-1" }] }]).pos.status();
  assert.equal(st.result, "OK");
  const st2 = await mk([{ status: 200, body: [{ deviceId: "ALTRO" }] }]).pos.status();
  assert.equal(st2.result, "ERROR");
});

test("baseUrl può essere forzato (es. host diretto)", async () => {
  const m = mockFetch([{ status: 200, body: [] }]);
  const pos = new KlearlyPos({ getSettings: () => settings, fetchImpl: m.fn, baseUrl: KLEARLY_API_URL + "/" });
  await pos.listTerminals();
  assert.equal(m.calls[0].url, KLEARLY_API_URL + "/terminals");
  assert.equal(m.calls[0].headers["X-Merchant-Token"], "tok_secret");
  assert.equal(m.calls[0].headers.Accept, "application/json");
});

test("stati con maiuscole diverse o sinonimi vengono riconosciuti", async () => {
  assert.equal(normalizeStatus("successful"), "Successful");
  assert.equal(normalizeStatus("CANCELLED"), "Aborted");
  assert.equal(normalizeStatus("Canceled"), "Aborted");
  assert.equal(normalizeStatus("Failed_Initiating"), "FailedInitiating");
  assert.equal(normalizeStatus("Processing"), null);
  for (const [raw, result] of [["successful", "APPROVED"], ["Cancelled", "ABORTED"], ["declined", "DECLINED"]]) {
    const { pos } = mk([{ status: 200, body: { paymentId: "P" } }, { status: 200, body: { status: raw } }]);
    assert.equal((await pos.purchase(req)).result, result, raw);
  }
});

test("dopo Annulla accettato lo stato finale non arriva: non si resta appesi", async () => {
  const stuck = Array.from({ length: 500 }, () => ({ status: 200, body: { status: "Processing" } }));
  const { pos, calls } = mk([{ status: 200, body: { paymentId: "PA" } }, { status: 200, body: { status: "Initiated" } }, ...stuck], { pollMs: 5, abortGraceMs: 30 });
  const p = pos.purchase(req);
  setTimeout(() => pos.abort(), 12);
  const res = await p;
  assert.equal(res.result, "ABORTED");
  assert.match(res.message, /Annullamento inviato/);
  assert.ok(calls.some((c) => c.method === "PUT" && c.url.endsWith("/abort/PA")));
  assert.equal(pos.active, null); // il terminale risulta di nuovo libero
});

test("se l'annullo viene rifiutato si continua a seguire il pagamento", async () => {
  const { pos } = mk([
    { status: 200, body: { paymentId: "PB" } },
    { status: 200, body: { status: "Processing" } },
    { status: 409, body: {} }, // PUT abort rifiutato
    { status: 200, body: { status: "Successful" } },
  ], { pollMs: 20, abortGraceMs: 1 });
  const p = pos.purchase(req);
  setTimeout(() => pos.abort(), 10);
  assert.equal((await p).result, "APPROVED");
});

test("senza token nelle impostazioni l'header non viene inviato (lo aggiunge il proxy)", async () => {
  const m = mockFetch([{ status: 200, body: { paymentId: "P" } }, { status: 200, body: { status: "Successful" } }]);
  const pos = new KlearlyPos({ getSettings: () => ({ terminalId: "DEV-1" }), fetchImpl: m.fn, pollMs: 1 });
  assert.equal((await pos.purchase({ transactionId: "T", amountCents: 1 })).result, "APPROVED");
  for (const c of m.calls) assert.equal("X-Merchant-Token" in c.headers, false);
  assert.deepEqual(JSON.parse(m.calls[0].body), { transactionType: "sale", amount: 1, deviceId: "DEV-1" });
});

test("elenco terminali: array diretto, oggetto con lista, id numerico, online per primi", async () => {
  assert.deepEqual(extractTerminals([{ deviceId: "A" }]).map((t) => t.deviceId), ["A"]);
  assert.deepEqual(extractTerminals({ terminals: [{ deviceId: 1855010742 }] }).map((t) => t.deviceId), ["1855010742"]);
  assert.deepEqual(extractTerminals({ data: [{ id: "X", name: "Bar" }] }), [{ deviceId: "X", label: "Bar", online: null }]);
  const l = extractTerminals([{ deviceId: "OFF", status: "Offline" }, { deviceId: "ON", online: true }, { deviceId: "?" }]);
  assert.deepEqual(l.map((t) => t.deviceId), ["ON", "OFF", "?"]);
  assert.deepEqual(extractTerminals({ message: "x" }), []);
  assert.deepEqual(extractTerminals(null), []);
});

test("listTerminals e status con risposta a oggetto", async () => {
  const m = mockFetch([{ status: 200, body: { terminals: [{ deviceId: "DEV-1", name: "Cassa 1", status: "online" }] } }, { status: 200, body: { terminals: [{ deviceId: "DEV-1" }] } }]);
  const pos = new KlearlyPos({ getSettings: () => settings, fetchImpl: m.fn });
  const r = await pos.listTerminals();
  assert.equal(r.terminals[0].online, true);
  assert.equal((await pos.status()).result, "OK");
});
