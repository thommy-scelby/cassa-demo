import { Cart, PRODUCTS, CATEGORIES, VAT_RATE, eur } from "./cart.js";
import { PosClient } from "./pos-client.js";
import { KlearlyPos } from "./klearly-client.js";
import { ILLUSTRATIONS } from "./illustrations.js";
import { t, setLang, getLang, locale, LANGS, applyStatic } from "./i18n.js";
import { loadSettings, saveSettings, clearSettings, validate, isConfigured, removeLegacyData } from "./settings.js";

const $ = (id) => document.getElementById(id);
const cart = new Cart();
removeLegacyData(); // pulisce dati e token salvati dalle versioni precedenti

// ---------- Persistenza vendite (solo comodità: se non disponibile, restano in memoria) ----------
const KEY = "cassa:sales";
let sales = [];
try { sales = JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { sales = []; }
const saveSales = () => { try { localStorage.setItem(KEY, JSON.stringify(sales)); } catch { /* ignora */ } };

// ---------- Log messaggi ----------
const logEl = $("log");
function onLog({ at, direction, payload }) {
  const cls = direction.startsWith("ECR") ? "out" : direction.includes("evento") || direction === "HTTP" ? "ev" : "in";
  const line = document.createElement("div");
  line.className = cls;
  line.textContent = `${at.toLocaleTimeString(locale())} ${direction}\n${JSON.stringify(payload, null, 1)}\n`;
  logEl.append(line);
  logEl.scrollTop = logEl.scrollHeight;
}

// Impostazioni (Terminal ID) lette dalle chiamate API. Il token lo aggiunge il proxy.
export const klearly = { ...loadSettings() };
const klearlyPos = new KlearlyPos({
  getSettings: () => klearly,
  onHttp: (h) => onLog({ at: new Date(), direction: "HTTP", payload: h }),
});
const client = new PosClient(klearlyPos, onLog);
// ---------- Navigazione tra sezioni ----------
const VIEWS = ["cassa", "vendite", "pos"];
function showView(name) {
  for (const v of VIEWS) $("view-" + v).hidden = v !== name;
  for (const b of document.querySelectorAll(".nav [data-view]")) b.setAttribute("aria-selected", String(b.dataset.view === name));
  if (name !== "cassa") closeOrder();
  window.scrollTo({ top: 0 });
}
for (const b of document.querySelectorAll(".nav [data-view]")) b.addEventListener("click", () => showView(b.dataset.view));

// ---------- Prodotti, categorie e ricerca ----------
const productsEl = $("products");
const pname = (id) => t("prod." + id);
const catColor = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.color]));
let activeCat = "all";
let query = "";

function renderCategories() {
  const wrap = $("cats");
  wrap.replaceChildren();
  for (const c of [{ id: "all" }, ...CATEGORIES]) {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "chip", textContent: t("cat." + c.id) });
    b.setAttribute("aria-pressed", String(c.id === activeCat));
    b.addEventListener("click", () => { activeCat = c.id; renderCategories(); renderProducts(); });
    wrap.append(b);
  }
}

function renderProducts() {
  const q = query.trim().toLowerCase();
  const list = PRODUCTS.filter((p) => (activeCat === "all" || p.cat === activeCat) && pname(p.id).toLowerCase().includes(q));
  productsEl.replaceChildren();
  for (const p of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "product";
    b.dataset.id = p.id;
    b.style.setProperty("--cat", catColor[p.cat]);
    const ic = Object.assign(document.createElement("span"), { className: "ic" });
    ic.innerHTML = ILLUSTRATIONS[p.id] ?? ""; // SVG statici definiti in illustrations.js
    b.append(
      ic,
      Object.assign(document.createElement("span"), { className: "n", textContent: pname(p.id) }),
      Object.assign(document.createElement("span"), { className: "p", textContent: eur(p.price) }),
    );
    b.addEventListener("click", () => { cart.add(p.id); renderCart(); });
    productsEl.append(b);
  }
  $("no-results").hidden = list.length > 0;
  renderQtyBadges();
}

function renderQtyBadges() {
  for (const b of productsEl.querySelectorAll(".product")) {
    b.querySelector(".q")?.remove();
    const qty = cart.lines.get(b.dataset.id);
    if (qty) b.append(Object.assign(document.createElement("span"), { className: "q", textContent: qty }));
  }
}
$("search").addEventListener("input", (e) => { query = e.target.value; renderProducts(); });

// ---------- Ordine (carrello) ----------
const orderEl = $("order");
const openOrder = () => { orderEl.classList.add("open"); $("scrim").hidden = false; };
function closeOrder() { orderEl.classList.remove("open"); $("scrim").hidden = true; }
$("cartbar").addEventListener("click", openOrder);
$("order-close").addEventListener("click", closeOrder);
$("scrim").addEventListener("click", closeOrder);

function renderCart() {
  const ul = $("lines");
  ul.replaceChildren();
  for (const i of cart.items()) {
    const li = document.createElement("li");
    const name = Object.assign(document.createElement("span"), { textContent: pname(i.id) });
    const qty = document.createElement("span");
    qty.className = "qty";
    const minus = Object.assign(document.createElement("button"), { type: "button", textContent: "−", ariaLabel: t("cart.remove", { name: pname(i.id) }) });
    const plus = Object.assign(document.createElement("button"), { type: "button", textContent: "+", ariaLabel: t("cart.add", { name: pname(i.id) }) });
    minus.onclick = () => { cart.remove(i.id); renderCart(); };
    plus.onclick = () => { cart.add(i.id); renderCart(); };
    qty.append(minus, document.createTextNode(String(i.qty)), plus);
    const tot = Object.assign(document.createElement("strong"), { className: "t", textContent: eur(i.total) });
    li.append(name, qty, tot);
    ul.append(li);
  }
  $("empty").hidden = !cart.isEmpty;
  $("vat-label").textContent = t("order.vat", { rate: VAT_RATE });
  $("net").textContent = eur(cart.netCents);
  $("vat").textContent = eur(cart.vatCents);
  $("total").textContent = eur(cart.totalCents);
  for (const id of ["btn-cash", "btn-card", "btn-clear"]) $(id).disabled = cart.isEmpty;

  // barra riepilogo (telefono)
  const count = cart.items().reduce((n, i) => n + i.qty, 0);
  $("cartbar").hidden = cart.isEmpty;
  $("cartbar-count").textContent = count === 1 ? t("cart.one") : t("cart.many", { n: count });
  $("cartbar-total").textContent = eur(cart.totalCents);
  if (cart.isEmpty) closeOrder();
  renderQtyBadges();
}
$("btn-clear").addEventListener("click", () => { cart.clear(); renderCart(); });

renderCategories();
renderProducts();

// ---------- Registro vendite ----------
const nextRef = () => "S" + String(sales.length + 1).padStart(4, "0");

function recordSale(method, extra = {}) {
  const sale = {
    ref: nextRef(),
    at: new Date().toISOString(),
    method,
    items: cart.items().map(({ id, name, qty, price }) => ({ id, name, qty, price })),
    totalCents: cart.totalCents,
    vatCents: cart.vatCents,
    status: "OK",
    ...extra,
  };
  sales.push(sale);
  saveSales();
  cart.clear();
  renderCart();
  renderSales();
  return sale;
}

function renderSales() {
  const body = $("sales-body");
  body.replaceChildren();
  for (const s of [...sales].reverse()) {
    const tr = document.createElement("tr");
    const when = new Date(s.at).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });
    const cells = [
      [t("sales.time"), when],
      [t("sales.ref"), s.ref],
      [t("sales.info"), `${when} · ${s.ref}`],
      [t("sales.method"), s.method === "CARD" ? `${t("sales.card")} ${s.pos?.card?.scheme ?? ""}`.trim() : t("sales.cash")],
      [t("sales.amount"), eur(s.totalCents)],
    ];
    for (const [label, text] of cells) {
      const td = Object.assign(document.createElement("td"), { textContent: text });
      td.dataset.label = label; // `dataset` è in sola lettura: si imposta a parte
      tr.append(td);
    }
    const st = Object.assign(document.createElement("td"), {
      textContent: s.status === "OK" ? t("sales.paid") : t("sales.voided"),
      className: s.status === "OK" ? "st-ok" : "st-void",
    });
    st.dataset.label = t("sales.status");
    tr.append(st);
    const actions = document.createElement("td");
    const rb = Object.assign(document.createElement("button"), { type: "button", textContent: t("sales.receipt"), className: "ghost small" });
    rb.onclick = () => showReceipt(s);
    actions.append(rb);
    tr.append(actions);
    body.append(tr);
  }
  const ok = sales.filter((s) => s.status === "OK");
  const sum = (m) => ok.filter((s) => s.method === m).reduce((t, s) => t + s.totalCents, 0);
  $("summary").replaceChildren(...[
    [t("sales.card"), sum("CARD")], [t("sales.cash"), sum("CASH")], [t("sales.total"), sum("CARD") + sum("CASH")],
  ].map(([label, cents]) => {
    const d = Object.assign(document.createElement("div"), { className: "stat" });
    d.append(Object.assign(document.createElement("span"), { textContent: label }), Object.assign(document.createElement("strong"), { textContent: eur(cents) }));
    return d;
  }));
  $("no-sales").hidden = sales.length > 0;
}

// ---------- Contanti ----------
$("btn-cash").addEventListener("click", () => showReceipt(recordSale("CASH")));

// ---------- Pagamento con carta ----------
const dlg = $("dlg-pay");
const screen = $("term-screen");
const ICONS = { WAIT_CARD: "💳", READING: "📡", PIN: "🔢", AUTHORIZING: "⏳" };
let paying = false;

function setTerminal({ icon, msg, card = "", cls = "", pulse = false }) {
  screen.className = "term-screen " + cls;
  $("term-icon").textContent = icon;
  $("term-icon").classList.toggle("pulse", pulse);
  $("term-msg").textContent = msg;
  $("term-card").textContent = card;
}

async function startCardPayment() {
  if (cart.isEmpty || paying) return;
  if (!isConfigured(klearly)) {
    alert(t("term.pickpos"));
    return openSettings();
  }
  paying = true;
  closeOrder();
  const amountCents = cart.totalCents;
  const transactionId = "TX" + Date.now();
  $("term-amount").textContent = eur(amountCents);
  $("pay-abort").hidden = false;
  $("pay-abort").disabled = false;
  $("pay-retry").hidden = true;
  $("pay-close").hidden = true;
  if (!dlg.open) dlg.showModal();
  setTerminal({ icon: "💳", msg: t("term.connecting"), pulse: true });

  let res;
  try {
    res = await client.purchase({ transactionId, amountCents, currency: "EUR" }, (e) => {
      setTerminal({
        icon: ICONS[e.stage] ?? "💳",
        msg: e.message,
        card: e.card ? `${e.card.scheme} ${e.card.maskedPan}` : $("term-card").textContent,
        pulse: true,
      });
    });
  } catch (err) {
    res = { result: "ERROR", message: String(err.message ?? err) };
  }
  paying = false;
  $("pay-abort").hidden = true;

  if (res.result === "APPROVED") {
    setTerminal({
      icon: "✅",
      msg: res.authCode ? `${res.message}\n${t("term.auth", { code: res.authCode })}` : res.message,
      card: res.card ? `${res.card.scheme} ${res.card.maskedPan}` : res.paymentId ? t("term.ref", { id: res.paymentId }) : "",
      cls: "ok",
    });
    $("term-msg").style.whiteSpace = "pre-line";
    const sale = recordSale("CARD", { pos: res });
    setTimeout(() => { dlg.close(); askReview(sale); }, 1400);
  } else {
    setTerminal({ icon: "❌", msg: res.message, card: res.declineCode ? t("term.code", { code: res.declineCode }) : res.paymentId ? t("term.ref", { id: res.paymentId }) : res.result, cls: "ko" });
    $("pay-retry").hidden = false;
    $("pay-close").hidden = false;
  }
}

$("btn-card").addEventListener("click", startCardPayment);
$("pay-retry").addEventListener("click", startCardPayment);
$("pay-close").addEventListener("click", () => dlg.close());
$("pay-abort").addEventListener("click", () => {
  $("pay-abort").disabled = true;
  setTerminal({ icon: "⏳", msg: t("term.cancelling"), pulse: true });
  client.abort();
});
dlg.addEventListener("cancel", (e) => { if (paying) e.preventDefault(); }); // Esc non chiude durante il pagamento

// ---------- Promemoria recensione (Tap To Review) ----------
const reviewDlg = $("dlg-review");
let afterReview = null;
function askReview(sale) {
  afterReview = () => showReceipt(sale);
  reviewDlg.showModal();
}
$("review-ok").addEventListener("click", () => reviewDlg.close());
reviewDlg.addEventListener("close", () => { const f = afterReview; afterReview = null; f?.(); });

// ---------- Ricevuta ----------
const rdlg = $("dlg-receipt");
function showReceipt(s) {
  const w = 34;
  const row = (l, r) => l + " ".repeat(Math.max(1, w - l.length - r.length)) + r;
  const lines = [
    t("rc.title").padStart(Math.floor((w + t("rc.title").length) / 2)),
    "-".repeat(w),
    ...s.items.map((i) => row(`${i.qty} x ${i.id ? pname(i.id) : i.name}`, eur(i.qty * i.price))),
    "-".repeat(w),
    row(t("rc.total"), eur(s.totalCents)),
    row(t("rc.vat", { rate: VAT_RATE }), eur(s.vatCents)),
    "",
    row(t("rc.payment"), s.method === "CARD" ? t("rc.card") : t("rc.cash")),
  ];
  if (s.method === "CARD" && s.pos) {
    const c = s.pos.card;
    if (c) lines.push(row(t("rc.scheme"), c.scheme), row(t("rc.cardlabel"), c.maskedPan.slice(-4).padStart(8, "*")), row(t("rc.mode"), c.entryMode));
    if (s.pos.terminalId) lines.push(row(t("rc.terminal"), String(s.pos.terminalId).slice(-14)));
    if (s.pos.authCode) lines.push(row(t("rc.auth"), s.pos.authCode));
    if (s.pos.stan) lines.push(row("STAN/RRN", `${s.pos.stan}/${s.pos.rrn}`));
    if (s.pos.paymentId) lines.push(row(t("rc.klearly"), String(s.pos.paymentId).slice(-14)));
  }
  lines.push("", `${s.ref}  ${new Date(s.at).toLocaleString(locale())}`, "", "      " + t("rc.nofiscal"));
  $("receipt").textContent = lines.join("\n");
  rdlg.showModal();
}
$("rcpt-close").addEventListener("click", () => rdlg.close());
$("rcpt-print").addEventListener("click", () => window.print());

$("btn-reset").addEventListener("click", () => {
  if (!sales.length || !confirm(t("sales.reset.confirm"))) return;
  sales = [];
  saveSales();
  renderSales();
});

renderCart();
renderSales();

// ---------- Impostazioni: solo il POS (Terminal ID), sempre salvato nel browser ----------
const sdlg = $("dlg-settings");

function renderConfigStatus() {
  const ok = isConfigured(klearly);
  $("cfg-status").textContent = ok ? t("set.ok", { id: klearly.terminalId }) : t("set.warn");
  $("pos-terminal").textContent = klearly.terminalId || t("pos.none");
  $("btn-settings").classList.toggle("needs", !ok);
}

function showErrors(errors = {}) {
  $("err-terminal").textContent = errors.terminalId ?? "";
  $("cfg-terminal").setAttribute("aria-invalid", String(!!errors.terminalId));
}

function openSettings() {
  $("cfg-lang").value = getLang();
  $("cfg-terminal").value = klearly.terminalId;
  $("cfg-devices").hidden = true;
  showErrors();
  renderConfigStatus();
  sdlg.showModal();
}

// ---------- Lingua (italiano / olandese), salvata nel browser ----------
for (const l of LANGS) $("cfg-lang").append(new Option(l.name, l.id));
$("cfg-lang").value = getLang();

for (const b of document.querySelectorAll(".lang [data-lang]")) {
  b.addEventListener("click", () => { if (setLang(b.dataset.lang)) applyLanguage(); });
}

function applyLanguage() {
  applyStatic();
  $("cfg-lang").value = getLang();
  for (const b of document.querySelectorAll(".lang [data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === getLang()));
  document.title = "Klearly " + t("app.brand");
  renderCategories();
  renderProducts();
  renderCart();
  renderSales();
  renderConfigStatus();
  $("cfg-devices").hidden = true; // l'elenco caricato era nella lingua precedente: va ricaricato
}
$("cfg-lang").addEventListener("change", (e) => {
  if (setLang(e.target.value)) applyLanguage();
});
applyLanguage();

$("btn-settings").addEventListener("click", openSettings);
$("cfg-close").addEventListener("click", () => sdlg.close());

$("cfg-form").addEventListener("submit", (e) => {
  e.preventDefault();
  // il terminale scelto dal menu ha la precedenza: l'ID non va riscritto a mano
  const r = validate({ terminalId: $("cfg-devices").value || $("cfg-terminal").value });
  showErrors(r.errors);
  if (!r.ok) return;
  Object.assign(klearly, r.value);
  const stored = saveSettings(r.value);
  renderConfigStatus();
  sdlg.close();
  if (!stored) alert(t("set.nostorage"));
});

$("cfg-clear").addEventListener("click", () => {
  clearSettings();
  Object.assign(klearly, { terminalId: "" });
  $("cfg-terminal").value = "";
  $("cfg-devices").hidden = true;
  showErrors();
  renderConfigStatus();
});

// ---------- Carica terminali (GET /terminals) ----------
$("cfg-load").addEventListener("click", async () => {
  const sel = $("cfg-devices");
  const btn = $("cfg-load");
  btn.disabled = true;
  btn.textContent = t("set.loading");
  try {
    const { terminals, raw } = await klearlyPos.listTerminals();
    sel.replaceChildren(new Option(terminals.length ? t("set.pick") : t("set.nodevices"), ""));
    for (const d of terminals) {
      const mark = d.online === true ? `● ${t("set.online")}` : d.online === false ? `○ ${t("set.offline")}` : "";
      const text = [d.label, d.deviceId, mark].filter(Boolean).join(" · ");
      sel.append(new Option(text, d.deviceId));
    }
    sel.hidden = false;
    showErrors();
    if (!terminals.length) {
      const keys = raw && typeof raw === "object" ? Object.keys(raw).join(", ") || t("set.empty") : typeof raw;
      showErrors({ terminalId: t("set.unrecognized", { keys }) });
    } else if (terminals.length === 1 && !$("cfg-terminal").value.trim()) {
      $("cfg-terminal").value = terminals[0].deviceId;
      sel.value = terminals[0].deviceId;
    }
  } catch (e) {
    showErrors({ terminalId: e.message });
  } finally {
    btn.disabled = false;
    btn.textContent = t("set.load");
  }
});
$("cfg-devices").addEventListener("change", (e) => {
  if (e.target.value) { $("cfg-terminal").value = e.target.value; showErrors(); }
});
$("cfg-terminal").addEventListener("input", () => { $("cfg-devices").value = ""; }); // se scrivi a mano, vale quello che scrivi

$("btn-clearlog").addEventListener("click", () => (logEl.textContent = ""));
$("btn-status").addEventListener("click", () => client.status());
