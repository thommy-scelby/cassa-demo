import { Cart, PRODUCTS, VAT_RATE, eur } from "./cart.js";
import { createSimulatedClient } from "./pos-client.js";
import { loadSettings, saveSettings, clearSettings, validate, isConfigured, maskToken } from "./settings.js";

const $ = (id) => document.getElementById(id);
const cart = new Cart();

// ---------- Persistenza vendite (solo comodità: se non disponibile, restano in memoria) ----------
const KEY = "cassa-demo:sales";
let sales = [];
try { sales = JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { sales = []; }
const saveSales = () => { try { localStorage.setItem(KEY, JSON.stringify(sales)); } catch { /* ignora */ } };

// ---------- Log messaggi ----------
const logEl = $("log");
function onLog({ at, direction, payload }) {
  const cls = direction.startsWith("ECR") ? "out" : direction.includes("evento") ? "ev" : "in";
  const line = document.createElement("div");
  line.className = cls;
  line.textContent = `${at.toLocaleTimeString("it-IT")} ${direction}\n${JSON.stringify(payload, null, 1)}\n`;
  logEl.append(line);
  logEl.scrollTop = logEl.scrollHeight;
}

const { client, sim } = createSimulatedClient(onLog);
$("sim-outcome").addEventListener("change", (e) => (sim.outcome = e.target.value));
$("sim-speed").addEventListener("change", (e) => (sim.speed = Number(e.target.value)));
$("btn-clearlog").addEventListener("click", () => (logEl.textContent = ""));
$("btn-status").addEventListener("click", () => client.status());

// ---------- Prodotti e carrello ----------
const productsEl = $("products");
for (const p of PRODUCTS) {
  const b = document.createElement("button");
  b.className = "product";
  b.innerHTML = `<span class="e">${p.emoji}</span><span class="n">${p.name}</span><span class="p">${eur(p.price)}</span>`;
  b.addEventListener("click", () => { cart.add(p.id); renderCart(); });
  productsEl.append(b);
}

function renderCart() {
  const ul = $("lines");
  ul.replaceChildren();
  for (const i of cart.items()) {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = `${i.emoji} ${i.name}`;
    const qty = document.createElement("span");
    qty.className = "qty";
    const minus = Object.assign(document.createElement("button"), { textContent: "−", ariaLabel: `Rimuovi ${i.name}` });
    const plus = Object.assign(document.createElement("button"), { textContent: "+", ariaLabel: `Aggiungi ${i.name}` });
    minus.onclick = () => { cart.remove(i.id); renderCart(); };
    plus.onclick = () => { cart.add(i.id); renderCart(); };
    qty.append(minus, document.createTextNode(` ${i.qty} `), plus);
    const tot = document.createElement("strong");
    tot.textContent = eur(i.total);
    li.append(name, qty, tot);
    ul.append(li);
  }
  $("empty").hidden = !cart.isEmpty;
  $("net").textContent = eur(cart.netCents);
  $("vat").textContent = eur(cart.vatCents);
  $("total").textContent = eur(cart.totalCents);
  for (const id of ["btn-cash", "btn-card", "btn-clear"]) $(id).disabled = cart.isEmpty;
}
$("btn-clear").addEventListener("click", () => { cart.clear(); renderCart(); });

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
    const cells = [
      new Date(s.at).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }),
      s.ref,
      s.method === "CARD" ? `💳 ${s.pos?.card?.scheme ?? "Carta"}` : "💶 Contanti",
      eur(s.totalCents),
    ];
    for (const c of cells) tr.append(Object.assign(document.createElement("td"), { textContent: c }));
    tr.append(Object.assign(document.createElement("td"), {
      textContent: s.status === "OK" ? "Incassato" : "Stornato",
      className: s.status === "OK" ? "st-ok" : "st-void",
    }));
    const actions = document.createElement("td");
    const rb = Object.assign(document.createElement("button"), { textContent: "Ricevuta", className: "ghost small" });
    rb.onclick = () => showReceipt(s);
    actions.append(rb);
    if (s.status === "OK" && s.method === "CARD") {
      const vb = Object.assign(document.createElement("button"), { textContent: "Storno", className: "ghost small" });
      vb.onclick = () => voidSale(s, vb);
      actions.append(" ", vb);
    }
    tr.append(actions);
    body.append(tr);
  }
  const ok = sales.filter((s) => s.status === "OK");
  const sum = (m) => ok.filter((s) => s.method === m).reduce((t, s) => t + s.totalCents, 0);
  $("summary").textContent = `Carta ${eur(sum("CARD"))} · Contanti ${eur(sum("CASH"))} · Totale ${eur(sum("CARD") + sum("CASH"))}`;
}

async function voidSale(sale, btn) {
  btn.disabled = true;
  const res = await client.void({ transactionId: sale.pos.transactionId, amountCents: sale.totalCents });
  if (res.result === "APPROVED") {
    sale.status = "VOID";
    saveSales();
    renderSales();
  } else {
    alert("Storno non riuscito: " + res.message);
    btn.disabled = false;
  }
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
  paying = true;
  const amountCents = cart.totalCents;
  const transactionId = "TX" + Date.now();
  $("term-amount").textContent = eur(amountCents);
  $("pay-abort").hidden = false;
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
    setTerminal({ icon: "✅", msg: `${res.message}\nAutorizzazione ${res.authCode}`, card: `${res.card.scheme} ${res.card.maskedPan}`, cls: "ok" });
    $("term-msg").style.whiteSpace = "pre-line";
    const sale = recordSale("CARD", { pos: res });
    setTimeout(() => { dlg.close(); showReceipt(sale); }, 1400);
  } else {
    setTerminal({ icon: "❌", msg: res.message, card: res.declineCode ? `Codice ${res.declineCode}` : res.result, cls: "ko" });
    $("pay-retry").hidden = false;
    $("pay-close").hidden = false;
  }
}

$("btn-card").addEventListener("click", startCardPayment);
$("pay-retry").addEventListener("click", startCardPayment);
$("pay-close").addEventListener("click", () => dlg.close());
$("pay-abort").addEventListener("click", () => client.abort());
dlg.addEventListener("cancel", (e) => { if (paying) e.preventDefault(); }); // Esc non chiude durante il pagamento

// ---------- Ricevuta ----------
const rdlg = $("dlg-receipt");
function showReceipt(s) {
  const w = 34;
  const row = (l, r) => l + " ".repeat(Math.max(1, w - l.length - r.length)) + r;
  const lines = [
    "      CASSA DEMO S.R.L.".padEnd(w),
    "   Via Finta 1 - 00100 Roma",
    "   P.IVA 00000000000 (fittizia)",
    "-".repeat(w),
    ...s.items.map((i) => row(`${i.qty} x ${i.name}`, eur(i.qty * i.price))),
    "-".repeat(w),
    row("TOTALE", eur(s.totalCents)),
    row(`di cui IVA ${VAT_RATE}%`, eur(s.vatCents)),
    "",
    row("Pagamento", s.method === "CARD" ? "CARTA" : "CONTANTI"),
  ];
  if (s.method === "CARD" && s.pos) {
    lines.push(
      row("Circuito", s.pos.card.scheme),
      row("Carta", s.pos.card.maskedPan.slice(-4).padStart(8, "*")),
      row("Modalità", s.pos.card.entryMode),
      row("Terminale", s.pos.terminalId),
      row("Auth", s.pos.authCode),
      row("STAN/RRN", `${s.pos.stan}/${s.pos.rrn}`),
    );
  }
  if (s.status !== "OK") lines.push("", "*** TRANSAZIONE STORNATA ***");
  lines.push("", `${s.ref}  ${new Date(s.at).toLocaleString("it-IT")}`, "", "  DOCUMENTO NON FISCALE - DEMO");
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

// ---------- Configurazione Klearly (X-Merchant-Token + Terminal ID) ----------
// `klearly` è lo stato letto dalle future chiamate API (token negli header, terminale per lo scambio importo).
const { settings: initial, remembered } = loadSettings();
export const klearly = { ...initial };

function renderConfigStatus() {
  const ok = isConfigured(klearly);
  $("cfg-status").textContent = ok
    ? `✅ Configurato · terminale ${klearly.terminalId} · token ${maskToken(klearly.merchantToken)}`
    : "⚠️ Non configurato";
  $("pos-terminal").textContent = klearly.terminalId || "non configurato";
}

function showErrors(errors = {}) {
  $("err-token").textContent = errors.merchantToken ?? "";
  $("err-terminal").textContent = errors.terminalId ?? "";
  $("cfg-token").setAttribute("aria-invalid", String(!!errors.merchantToken));
  $("cfg-terminal").setAttribute("aria-invalid", String(!!errors.terminalId));
}

$("cfg-token").value = klearly.merchantToken;
$("cfg-terminal").value = klearly.terminalId;
$("cfg-remember").checked = remembered;
renderConfigStatus();

$("cfg-toggle").addEventListener("click", (e) => {
  const input = $("cfg-token");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  e.currentTarget.textContent = show ? "Nascondi" : "Mostra";
  e.currentTarget.setAttribute("aria-pressed", String(show));
});

$("cfg-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const r = validate({ merchantToken: $("cfg-token").value, terminalId: $("cfg-terminal").value });
  showErrors(r.errors);
  if (!r.ok) return;
  Object.assign(klearly, r.value);
  const stored = saveSettings(r.value, $("cfg-remember").checked);
  renderConfigStatus();
  if (!stored) $("cfg-status").textContent += " (non salvabile nel browser: resta solo in questa pagina)";
});

$("cfg-clear").addEventListener("click", () => {
  clearSettings();
  Object.assign(klearly, { merchantToken: "", terminalId: "" });
  $("cfg-form").reset();
  $("cfg-token").type = "password";
  $("cfg-toggle").textContent = "Mostra";
  showErrors();
  renderConfigStatus();
});
