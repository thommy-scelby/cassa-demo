import test from "node:test";
import assert from "node:assert/strict";
import { TRANSLATIONS, LANGS } from "../js/i18n.js";

test("solo italiano e olandese", () => {
  assert.deepEqual(LANGS.map((l) => l.id), ["it", "nl"]);
});

test("ogni testo esiste in entrambe le lingue e nessuno è vuoto", () => {
  const it = Object.keys(TRANSLATIONS.it).sort();
  const nl = Object.keys(TRANSLATIONS.nl).sort();
  assert.deepEqual(nl, it);
  for (const l of ["it", "nl"]) for (const [k, v] of Object.entries(TRANSLATIONS[l])) assert.ok(v.trim(), `${l}:${k} vuoto`);
});

test("i segnaposto {x} sono gli stessi nelle due lingue", () => {
  const ph = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of Object.keys(TRANSLATIONS.it)) assert.equal(ph(TRANSLATIONS.nl[k]), ph(TRANSLATIONS.it[k]), k);
});

test("la lingua scelta viene salvata e ripresa al riavvio", async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const a = await import("../js/i18n.js?a");
  assert.equal(a.getLang(), "it"); // predefinita
  assert.equal(a.setLang("nl"), true);
  assert.equal(store.get("cassa:lang"), "nl");
  assert.equal(a.t("pay.cash"), "Contant");
  assert.equal(a.locale(), "nl-NL");
  assert.equal(a.setLang("de"), false); // lingue non previste: ignorate
  assert.equal(a.getLang(), "nl");
  const b = await import("../js/i18n.js?b"); // "riapertura" della pagina
  assert.equal(b.getLang(), "nl");
  assert.equal(b.t("order.vat", { rate: 22 }), "Btw 22%");
  store.set("cassa:lang", "xx"); // valore salvato non valido: si torna all'italiano
  const c = await import("../js/i18n.js?c");
  assert.equal(c.getLang(), "it");
  delete globalThis.localStorage;
});
