import test from "node:test";
import assert from "node:assert/strict";
import { Cart, PRODUCTS, CATEGORIES } from "../js/cart.js";
import { ILLUSTRATIONS } from "../js/illustrations.js";
import { validate, isConfigured } from "../js/settings.js";

test("tutti gli articoli costano 15 centesimi e hanno categoria e illustrazione", () => {
  const cats = new Set(CATEGORIES.map((c) => c.id));
  for (const p of PRODUCTS) {
    assert.equal(p.price, 15, p.id);
    assert.ok(cats.has(p.cat), `categoria di ${p.id}`);
    assert.match(ILLUSTRATIONS[p.id] ?? "", /^<svg /, `illustrazione di ${p.id}`);
  }
});

test("carrello: totali in centesimi e IVA", () => {
  const c = new Cart();
  c.add("caffe"); c.add("caffe"); c.add("panino");
  assert.equal(c.totalCents, 45);
  assert.equal(c.netCents + c.vatCents, c.totalCents);
  c.remove("panino");
  assert.equal(c.totalCents, 30);
  c.clear();
  assert.equal(c.isEmpty, true);
  assert.equal(c.totalCents, 0);
});

test("impostazioni: solo il Terminal ID", () => {
  assert.equal(validate({}).ok, false);
  assert.equal(validate({ terminalId: "A B" }).errors.terminalId, "Il Terminal ID non può contenere spazi");
  const r = validate({ terminalId: "  0B51D48D-7E47  " });
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { terminalId: "0B51D48D-7E47" });
  assert.equal(isConfigured({ terminalId: "" }), false);
  assert.equal(isConfigured({ terminalId: "X" }), true);
});
