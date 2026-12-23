import { Cart, PRODUCTS, VAT_RATE, eur } from "./cart.js";
import { createSimulatedClient } from "./pos-client.js";
import { KlearlyPos } from "./klearly-client.js";
import { loadSettings, saveSettings, clearSettings, validate, isConfigured, maskToken } from "./settings.js";

const $ = (id) => document.getElementById(id);
const cart = new Cart();
let realMode = false; // true = chiamate reali a Klearly (produzione)

// ---------- Persistenza vendite (solo comodità: se non disponibile, restano in memoria) ----------
const KEY = "cassa-demo:sales";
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
  if (realMode && !confirm(`Rimborso REALE di ${eur(sale.totalCents)} sul terminale Klearly. Procedere?`)) return;
  btn.disabled = true;
  btn.textContent = "Storno in corso…";
  const res = await client.void({ transactionId: sale.pos.transactionId, amountCents: sale.totalCents });
  btn.textContent = "Storno";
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
    setTimeout(() => { dlg.close(); showReceipt(sale); }, 1400);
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
    const c = s.pos.card;
    if (c) lines.push(row("Circuito", c.scheme), row("Carta", c.maskedPan.slice(-4).padStart(8, "*")), row("Modalità", c.entryMode));
    if (s.pos.terminalId) lines.push(row("Terminale", String(s.pos.terminalId).slice(-14)));
    if (s.pos.authCode) lines.push(row("Auth", s.pos.authCode));
    if (s.pos.stan) lines.push(row("STAN/RRN", `${s.pos.stan}/${s.pos.rrn}`));
    if (s.pos.paymentId) lines.push(row("Rif. Klearly", String(s.pos.paymentId).slice(-14)));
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

// ---------- Impostazioni Klearly (X-Merchant-Token + Terminal ID), sempre salvate nel browser ----------
// `klearly` è lo stato letto dalle chiamate API (token negli header, terminale nel deviceId).
export const klearly = { ...loadSettings() };
const sdlg = $("dlg-settings");

function renderConfigStatus() {
  const ok = isConfigured(klearly);
  $("cfg-status").textContent = ok
    ? `✅ Configurato · terminale ${klearly.terminalId} · token ${maskToken(klearly.merchantToken)}`
    : "⚠️ Non configurato: inserisci token e Terminal ID";
  $("pos-terminal").textContent = klearly.terminalId || "non configurato";
  $("btn-settings").classList.toggle("needs", !ok);
}

function showErrors(errors = {}) {
  $("err-token").textContent = errors.merchantToken ?? "";
  $("err-terminal").textContent = errors.terminalId ?? "";
  $("cfg-token").setAttribute("aria-invalid", String(!!errors.merchantToken));
  $("cfg-terminal").setAttribute("aria-invalid", String(!!errors.terminalId));
}

function openSettings() {
  $("cfg-token").value = klearly.merchantToken;
  $("cfg-terminal").value = klearly.terminalId;
  $("cfg-token").type = "password";
  $("cfg-toggle").textContent = "Mostra";
  $("cfg-toggle").setAttribute("aria-pressed", "false");
  $("cfg-devices").hidden = true;
  showErrors();
  renderConfigStatus();
  sdlg.showModal();
}

renderConfigStatus();
$("btn-settings").addEventListener("click", openSettings);
$("cfg-close").addEventListener("click", () => sdlg.close());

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
  const stored = saveSettings(r.value);
  renderConfigStatus();
  sdlg.close();
  if (!stored) alert("Il browser non permette di salvare le impostazioni (navigazione privata?): restano valide solo finché la pagina è aperta.");
});

$("cfg-clear").addEventListener("click", () => {
  clearSettings();
  Object.assign(klearly, { merchantToken: "", terminalId: "" });
  $("cfg-token").value = "";
  $("cfg-terminal").value = "";
  $("cfg-devices").hidden = true;
  showErrors();
  renderConfigStatus();
  if (realMode) applyMode("sim"); // senza credenziali si torna al simulatore
});

// ---------- Collegamento POS: simulatore oppure Klearly (produzione) ----------
const klearlyPos = new KlearlyPos({
  getSettings: () => klearly,
  onHttp: (h) => onLog({ at: new Date(), direction: "HTTP", payload: h }),
});

function applyMode(mode) {
  realMode = mode === "klearly";
  client.pos = realMode ? klearlyPos : sim;
  $("pos-mode").value = mode;
  $("sim-outcome").disabled = $("sim-speed").disabled = realMode;
  const badge = $("mode-badge");
  badge.textContent = realMode ? "PRODUZIONE · PAGAMENTI REALI" : "DEMO · nessun pagamento reale";
  badge.classList.toggle("live", realMode);
  $("pos-title-mode").textContent = realMode ? "(Klearly – reale)" : "(simulato)";
}

$("pos-mode").addEventListener("change", (e) => {
  const mode = e.target.value;
  if (mode === "klearly") {
    if (!isConfigured(klearly)) {
      applyMode("sim");
      alert("Inserisci prima X-Merchant-Token e Terminal ID nelle Impostazioni.");
      return openSettings();
    }
    if (!confirm("Passi all'ambiente di PRODUZIONE Klearly.\nOgni pagamento con carta e ogni storno saranno REALI.\nContinuare?")) return applyMode("sim");
  }
  applyMode(mode);
});
applyMode("sim"); // si parte sempre dal simulatore


// ---------- Carica terminali (GET /terminals) ----------
$("cfg-load").addEventListener("click", async () => {
  const token = $("cfg-token").value.trim();
  const sel = $("cfg-devices");
  showErrors(token ? {} : { merchantToken: "Inserisci il token per caricare i terminali" });
  if (!token) return;
  const btn = $("cfg-load");
  btn.disabled = true;
  btn.textContent = "Carico…";
  try {
    const list = await klearlyPos.listTerminals(token);
    sel.replaceChildren(new Option(list.length ? "Scegli un terminale…" : "Nessun terminale trovato", ""));
    for (const d of list) {
      const extra = d.name ?? d.deviceName ?? d.serialNumber ?? "";
      sel.append(new Option(extra ? `${extra} – ${d.deviceId}` : d.deviceId, d.deviceId));
    }
    sel.hidden = false;
  } catch (e) {
    showErrors({ merchantToken: e.message });
  } finally {
    btn.disabled = false;
    btn.textContent = "Carica terminali";
  }
});
$("cfg-devices").addEventListener("change", (e) => {
  if (e.target.value) $("cfg-terminal").value = e.target.value;
});
