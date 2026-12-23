import test from "node:test";
import assert from "node:assert/strict";
import { KlearlyPos, KLEARLY_BASE_URL } from "../js/klearly-client.js";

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

  assert.equal(calls[0].url, KLEARLY_BASE_URL + "/payments/sessions");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(calls[0].body), { transactionType: "Sale", amount: 1250, deviceId: "DEV-1" });
  for (const c of calls) assert.equal(c.headers["X-Merchant-Token"], "tok_secret");
  assert.equal(calls[1].url, KLEARLY_BASE_URL + "/payments/sessions/P1");
});

test("la produzione è l'host predefinito", () => {
  assert.equal(KLEARLY_BASE_URL, "https://api.partner.klearly.eu");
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
  assert.deepEqual(JSON.parse(calls[0].body), { transactionType: "Sale", amount: 1250, deviceId: "DEV-1", tip: 100 });
});

test("storno = Refund sullo stesso endpoint", async () => {
  const { pos, calls } = mk([{ status: 200, body: { paymentId: "R1" } }, { status: 200, body: { status: "Successful" } }]);
  const res = await pos.void(req);
  assert.equal(res.command, "VOID");
  assert.equal(res.result, "APPROVED");
  assert.equal(JSON.parse(calls[0].body).transactionType, "Refund");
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
  assert.match(r.message, /Token non valido/);

  r = await mk([{ throw: true }]).pos.purchase(req);
  assert.match(r.message, /CORS/);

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

test("elenco terminali con token passato a mano e status", async () => {
  const { pos, calls } = mk([{ status: 200, body: [{ deviceId: "DEV-1" }, { deviceId: "DEV-2" }] }]);
  const list = await pos.listTerminals("altro_token");
  assert.equal(list.length, 2);
  assert.equal(calls[0].headers["X-Merchant-Token"], "altro_token");

  const st = await mk([{ status: 200, body: [{ deviceId: "DEV-1" }] }]).pos.status();
  assert.equal(st.result, "OK");
  const st2 = await mk([{ status: 200, body: [{ deviceId: "ALTRO" }] }]).pos.status();
  assert.equal(st2.result, "ERROR");
});

test("con proxy impostato le chiamate vanno al proxy, con lo stesso token", async () => {
  const m = mockFetch([{ status: 200, body: [] }]);
  const pos = new KlearlyPos({ getSettings: () => ({ ...settings, proxyUrl: "https://p.example.workers.dev/" }), fetchImpl: m.fn });
  await pos.listTerminals();
  assert.equal(m.calls[0].url, "https://p.example.workers.dev/terminals");
  assert.equal(m.calls[0].headers["X-Merchant-Token"], "tok_secret");
});
