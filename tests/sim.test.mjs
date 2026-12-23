import test from "node:test";
import assert from "node:assert/strict";
import { SimulatedPos } from "../js/pos-simulator.js";
import { Cart } from "../js/cart.js";

const req = (o = {}) => ({ transactionId: "T1", amountCents: 1000, currency: "EUR", ...o });

test("approva e poi storna", async () => {
  const pos = new SimulatedPos({ speed: 0 });
  const r = await pos.purchase(req());
  assert.equal(r.result, "APPROVED");
  assert.match(r.authCode, /^\d{6}$/);
  const v = await pos.void(req());
  assert.equal(v.result, "APPROVED");
  assert.equal((await pos.void(req())).result, "ERROR"); // doppio storno
});

test("esiti negativi", async () => {
  for (const [outcome, result] of [["DECLINED", "DECLINED"], ["INSUFFICIENT_FUNDS", "DECLINED"], ["TIMEOUT", "TIMEOUT"]]) {
    const pos = new SimulatedPos({ speed: 0, outcome });
    assert.equal((await pos.purchase(req())).result, result);
  }
  const pin = new SimulatedPos({ speed: 0, outcome: "PIN_WRONG" });
  assert.equal((await pin.purchase(req({ amountCents: 9000 }))).result, "DECLINED");
});

test("importo non valido e annullamento", async () => {
  const pos = new SimulatedPos({ speed: 0.01 });
  assert.equal((await pos.purchase(req({ amountCents: 0 }))).result, "ERROR");
  const p = pos.purchase(req());
  setTimeout(() => pos.abort(), 5);
  assert.equal((await p).result, "ABORTED");
  assert.equal((await pos.status()).busy, false);
});

test("carrello: totali e IVA in centesimi", () => {
  const c = new Cart();
  c.add("caffe"); c.add("caffe"); c.add("panino");
  assert.equal(c.totalCents, 120 * 2 + 550);
  assert.equal(c.netCents + c.vatCents, c.totalCents);
  c.remove("panino");
  assert.equal(c.totalCents, 240);
});

import { validate, maskToken, authHeaders, isConfigured } from "../js/settings.js";

test("impostazioni Klearly: validazione, maschera, header", () => {
  assert.equal(validate({}).ok, false);
  assert.equal(validate({ merchantToken: "a b", terminalId: "T1" }).errors.merchantToken, "Il token non può contenere spazi");
  const r = validate({ merchantToken: "  tok_12345678  ", terminalId: " T-001 " });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { merchantToken: "tok_12345678", terminalId: "T-001", proxyUrl: "" });
  assert.equal(validate({ merchantToken: "a", terminalId: "b", proxyUrl: "http://x.it" }).ok, false);
  assert.equal(validate({ merchantToken: "a", terminalId: "b", proxyUrl: "https://x.it/" }).value.proxyUrl, "https://x.it");
  assert.equal(maskToken("tok_12345678"), "••••5678");
  assert.equal(maskToken("abc"), "•••");
  assert.deepEqual(authHeaders(r.value), { "X-Merchant-Token": "tok_12345678" });
  assert.equal(isConfigured({ merchantToken: "x", terminalId: "" }), false);
});
