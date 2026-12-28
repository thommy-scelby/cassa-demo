import { Cart, PRODUCTS, CATEGORIES, VAT_RATE, eur } from "./cart.js";
import { PosClient } from "./pos-client.js";
import { KlearlyPos } from "./klearly-client.js";
import { ILLUSTRATIONS } from "./illustrations.js";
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
  line.textContent = `${at.toLocaleTimeString("it-IT")} ${direction}\n${JSON.stringify(payload, null, 1)}\n`;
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
const catColor = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.color]));
let activeCat = "all";
let query = "";

function renderCategories() {
  const wrap = $("cats");
  wrap.replaceChildren();
  for (const c of [{ id: "all", name: "Tutti" }, ...CATEGORIES]) {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "chip", textContent: c.name });
    b.setAttribute("aria-pressed", String(c.id === activeCat));
    b.addEventListener("click", () => { activeCat = c.id; renderCategories(); renderProducts(); });
    wrap.append(b);
  }
}

function renderProducts() {
  const q = query.trim().toLowerCase();
  const list = PRODUCTS.filter((p) => (activeCat === "all" || p.cat === activeCat) && p.name.toLowerCase().includes(q));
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
      Object.assign(document.createElement("span"), { className: "n", textContent: p.name }),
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
    const name = Object.assign(document.createElement("span"), { textContent: i.name });
    const qty = document.createElement("span");
    qty.className = "qty";
    const minus = Object.assign(document.createElement("button"), { type: "button", textContent: "−", ariaLabel: `Rimuovi ${i.name}` });
    const plus = Object.assign(document.createElement("button"), { type: "button", textContent: "+", ariaLabel: `Aggiungi ${i.name}` });
    minus.onclick = () => { cart.remove(i.id); renderCart(); };
    plus.onclick = () => { cart.add(i.id); renderCart(); };
    qty.append(minus, document.createTextNode(String(i.qty)), plus);
    const tot = Object.assign(document.createElement("strong"), { className: "t", textContent: eur(i.total) });
    li.append(name, qty, tot);
    ul.append(li);
  }
  $("empty").hidden = !cart.isEmpty;
  $("net").textContent = eur(cart.netCents);
  $("vat").textContent = eur(cart.vatCents);
  $("total").textContent = eur(cart.totalCents);
  for (const id of ["btn-cash", "btn-card", "btn-clear"]) $(id).disabled = cart.isEmpty;

  // barra riepilogo (telefono)
  const count = cart.items().reduce((n, i) => n + i.qty, 0);
  $("cartbar").hidden = cart.isEmpty;
  $("cartbar-count").textContent = count === 1 ? "1 articolo" : `${count} articoli`;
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
    items: cart.items().map(({ name, qty, price }) => ({ name, qty, price })),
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
    const when = new Date(s.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
    const cells = [
      ["Ora", when],
      ["Rif.", s.ref],
      ["Info", `${when} · ${s.ref}`],
      ["Metodo", s.method === "CARD" ? `Carta ${s.pos?.card?.scheme ?? ""}`.trim() : "Contanti"],
      ["Importo", eur(s.totalCents)],
    ];
    for (const [label, text] of cells) {
      const td = Object.assign(document.createElement("td"), { textContent: text });
      td.dataset.label = label; // `dataset` è in sola lettura: si imposta a parte
      tr.append(td);
    }
    const st = Object.assign(document.createElement("td"), {
      textContent: s.status === "OK" ? "Incassato" : "Stornato",
      className: s.status === "OK" ? "st-ok" : "st-void",
    });
    st.dataset.label = "Stato";
    tr.append(st);
    const actions = document.createElement("td");
    const rb = Object.assign(document.createElement("button"), { type: "button", textContent: "Ricevuta", className: "ghost small" });
    rb.onclick = () => showReceipt(s);
    actions.append(rb);
    tr.append(actions);
    body.append(tr);
  }
  const ok = sales.filter((s) => s.status === "OK");
  const sum = (m) => ok.filter((s) => s.method === m).reduce((t, s) => t + s.totalCents, 0);
  $("summary").replaceChildren(...[
    ["Carta", sum("CARD")], ["Contanti", sum("CASH")], ["Totale", sum("CARD") + sum("CASH")],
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
    alert("Scegli prima il POS nelle Impostazioni.");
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
  setTerminal({ icon: "💳", msg: "Connessione al terminale…", pulse: true });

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
      msg: res.authCode ? `${res.message}\nAutorizzazione ${res.authCode}` : res.message,
      card: res.card ? `${res.card.scheme} ${res.card.maskedPan}` : res.paymentId ? `Rif. ${res.paymentId}` : "",
      cls: "ok",
    });
    $("term-msg").style.whiteSpace = "pre-line";
    const sale = recordSale("CARD", { pos: res });
    setTimeout(() => { dlg.close(); askReview(sale); }, 1400);
  } else {
    setTerminal({ icon: "❌", msg: res.message, card: res.declineCode ? `Codice ${res.declineCode}` : res.paymentId ? `Rif. ${res.paymentId}` : res.result, cls: "ko" });
    $("pay-retry").hidden = false;
    $("pay-close").hidden = false;
  }
}

$("btn-card").addEventListener("click", startCardPayment);
$("pay-retry").addEventListener("click", startCardPayment);
$("pay-close").addEventListener("click", () => dlg.close());
$("pay-abort").addEventListener("click", () => {
  $("pay-abort").disabled = true;
  setTerminal({ icon: "⏳", msg: "Annullamento in corso…", pulse: true });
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
    "CASSA".padStart(Math.floor((w + 5) / 2)),
    "-".repeat(w),
    ...s.items.map((i) => row(`${i.qty} x ${i.name}`, eur(i.qty * i.price))),
    "-".repeat(w),
    row("TOTALE", eur(s.totalCents)),
    row(`di cui IVA ${VAT_RATE}%`, eur(s.vatCents)),
    "",
    row("Pagamento", s.method === "CARD" ? "CARTA" : "CONTANTI"),
  ];
  if (s.method === "CARD" && s.pos) {
    const c = s.pos.card;
    if (c) lines.push(row("Circuito", c.scheme), row("Carta", c.maskedPan.slice(-4).padStart(8, "*")), row("Modalità", c.entryMode));
    if (s.pos.terminalId) lines.push(row("Terminale", String(s.pos.terminalId).slice(-14)));
    if (s.pos.authCode) lines.push(row("Auth", s.pos.authCode));
    if (s.pos.stan) lines.push(row("STAN/RRN", `${s.pos.stan}/${s.pos.rrn}`));
    if (s.pos.paymentId) lines.push(row("Rif. Klearly", String(s.pos.paymentId).slice(-14)));
  }
  lines.push("", `${s.ref}  ${new Date(s.at).toLocaleString("it-IT")}`, "", "      DOCUMENTO NON FISCALE");
  $("receipt").textContent = lines.join("\n");
  rdlg.showModal();
}
$("rcpt-close").addEventListener("click", () => rdlg.close());
$("rcpt-print").addEventListener("click", () => window.print());

$("btn-reset").addEventListener("click", () => {
  if (!sales.length || !confirm("Azzerare le vendite di oggi?")) return;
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
  $("cfg-status").textContent = ok ? `✅ POS selezionato: ${klearly.terminalId}` : "⚠️ Scegli il POS su cui inviare i pagamenti";
  $("pos-terminal").textContent = klearly.terminalId || "non configurato";
  $("btn-settings").classList.toggle("needs", !ok);
}

function showErrors(errors = {}) {
  $("err-terminal").textContent = errors.terminalId ?? "";
  $("cfg-terminal").setAttribute("aria-invalid", String(!!errors.terminalId));
}

function openSettings() {
  $("cfg-terminal").value = klearly.terminalId;
  $("cfg-devices").hidden = true;
  showErrors();
  renderConfigStatus();
  sdlg.showModal();
}

renderConfigStatus();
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
  if (!stored) alert("Il browser non permette di salvare le impostazioni (navigazione privata?): restano valide solo finché la pagina è aperta.");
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
  btn.textContent = "Carico…";
  try {
    const { terminals, raw } = await klearlyPos.listTerminals();
    sel.replaceChildren(new Option(terminals.length ? "Scegli un terminale…" : "Nessun terminale trovato", ""));
    for (const d of terminals) {
      const mark = d.online === true ? "● online" : d.online === false ? "○ offline" : "";
      const text = [d.label, d.deviceId, mark].filter(Boolean).join(" · ");
      sel.append(new Option(text, d.deviceId));
    }
    sel.hidden = false;
    showErrors();
    if (!terminals.length) {
      const keys = raw && typeof raw === "object" ? Object.keys(raw).join(", ") || "vuoto" : typeof raw;
      showErrors({ terminalId: `Risposta di Klearly senza terminali riconoscibili (${keys}). Vedi il log nella scheda POS.` });
    } else if (terminals.length === 1 && !$("cfg-terminal").value.trim()) {
      $("cfg-terminal").value = terminals[0].deviceId;
      sel.value = terminals[0].deviceId;
    }
  } catch (e) {
    showErrors({ terminalId: e.message });
  } finally {
    btn.disabled = false;
    btn.textContent = "Carica terminali";
  }
});
$("cfg-devices").addEventListener("change", (e) => {
  if (e.target.value) { $("cfg-terminal").value = e.target.value; showErrors(); }
});
$("cfg-terminal").addEventListener("input", () => { $("cfg-devices").value = ""; }); // se scrivi a mano, vale quello che scrivi

$("btn-clearlog").addEventListener("click", () => (logEl.textContent = ""));
$("btn-status").addEventListener("click", () => client.status());
