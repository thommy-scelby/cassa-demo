// Client per le API Klearly "POS to App": status(), purchase(req, onEvent), void(req), abort().
//   status(), purchase(req, onEvent), void(req), abort()
// Endpoint (documento "Recap integrazione tecnica"):
//   GET  /terminals                          elenco dispositivi (deviceId)
//   POST /payments/sessions                  transactionType "sale" / "refund" (minuscolo!) -> paymentId
//   GET  /payments/sessions/{paymentId}      status (polling)
//   PUT  /payments/sessions/abort/{paymentId} annulla
// Ogni chiamata porta l'header X-Merchant-Token. AMBIENTE: PRODUZIONE (pagamenti reali).

// Host reale di Klearly (produzione). Il browser non può chiamarlo direttamente (CORS),
// quindi di default passa dal proxy Cloudflare, che inoltra la richiesta qui.
export const KLEARLY_API_URL = "https://api.partner.klearly.eu";
export const DEFAULT_PROXY_URL = "https://klearly-proxy.scethomas25.workers.dev";

export const FINAL_STATUSES = new Set(["Successful", "Failed", "Aborted", "FailedInitiating", "FailedAborting"]);

// Lo status può arrivare con maiuscole/minuscole diverse o con sinonimi: lo riportiamo ai nomi della documentazione.
const STATUS_ALIASES = {
  successful: "Successful", success: "Successful", approved: "Successful", completed: "Successful",
  failed: "Failed", declined: "Failed", rejected: "Failed",
  aborted: "Aborted", cancelled: "Aborted", canceled: "Aborted",
  failedinitiating: "FailedInitiating", failedaborting: "FailedAborting",
};
export const normalizeStatus = (raw) => STATUS_ALIASES[String(raw ?? "").toLowerCase().replace(/[\s_-]/g, "")] ?? null;

function detail(d) {
  if (!d) return "";
  const t = typeof d === "string" ? d : (d.message || d.error || d.detail || JSON.stringify(d));
  return `: ${String(t).slice(0, 160)}`;
}

/** Cerca l'elenco dei dispositivi: array diretto oppure dentro un oggetto (terminals, devices, data, items…). */
function findArray(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    for (const k of ["terminals", "devices", "data", "items", "results", "content"]) {
      if (Array.isArray(data[k])) return data[k];
    }
    const nested = Object.values(data).find(Array.isArray);
    if (nested) return nested;
  }
  return [];
}

function onlineFlag(d) {
  for (const k of ["online", "isOnline", "connected", "isConnected"]) if (typeof d[k] === "boolean") return d[k];
  const st = d.status ?? d.connectionStatus ?? d.state;
  if (typeof st === "string") {
    const l = st.toLowerCase();
    if (/^(online|connected|active|available|ready)$/.test(l)) return true;
    if (/(offline|disconnected|inactive|unavailable)/.test(l)) return false;
  }
  return null; // non indicato da Klearly
}

/** Normalizza la risposta di GET /terminals: [{ deviceId, label, online }], online per primi. */
export function extractTerminals(data) {
  return findArray(data)
    .map((d) => {
      if (typeof d === "string" || typeof d === "number") return { deviceId: String(d), label: "", online: null };
      const id = d?.deviceId ?? d?.id ?? d?.terminalId ?? d?.serialNumber;
      if (id == null || id === "") return null;
      const label = [d.name, d.deviceName, d.label, d.model, d.serialNumber].find((v) => typeof v === "string" && v && v !== String(id)) ?? "";
      return { deviceId: String(id), label, online: onlineFlag(d) };
    })
    .filter(Boolean)
    .sort((a, b) => (b.online === true) - (a.online === true));
}

export class KlearlyError extends Error {
  constructor(message, { status = null, body = null, network = false } = {}) {
    super(message);
    this.status = status;
    this.body = body;
    this.network = network;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class KlearlyPos {
  /**
   * @param {object} o
   * @param {() => {merchantToken:string, terminalId:string}} o.getSettings
   * @param {string} [o.baseUrl]
   * @param {typeof fetch} [o.fetchImpl]
   * @param {number} [o.pollMs]     intervallo di polling (la documentazione indica ~1 s)
   * @param {number} [o.timeoutMs]  dopo questo tempo senza esito finale si tenta l'annullo
   * @param {(h:object)=>void} [o.onHttp] log delle chiamate (mai gli header: contengono il token)
   */
  constructor({ getSettings, baseUrl, fetchImpl, pollMs = 1000, timeoutMs = 180_000, abortGraceMs = 8000, onHttp = () => {} }) {
    this.getSettings = getSettings;
    this.fixedBase = baseUrl?.replace(/\/$/, "");
    this.fetchImpl = fetchImpl ?? ((...a) => globalThis.fetch(...a));
    this.pollMs = pollMs;
    this.timeoutMs = timeoutMs;
    this.abortGraceMs = abortGraceMs; // dopo un annullo accettato, tempo massimo di attesa dello stato finale
    this.onHttp = onHttp;
    this.active = null; // { paymentId, aborted }
  }

  /** Proxy predefinito (CORS). Si può forzare un altro host con l'opzione `baseUrl`. */
  get baseUrl() {
    return this.fixedBase ?? DEFAULT_PROXY_URL;
  }

  // ---------- HTTP ----------
  async #request(method, path, { body, token } = {}) {
    // Di norma il token lo aggiunge il proxy (segreto lato server). Se è presente in `getSettings`
    // (uso diretto o sviluppo) viene inviato nell'header X-Merchant-Token.
    const merchantToken = token ?? this.getSettings().merchantToken;
    this.onHttp({ request: `${method} ${path}`, body: body ?? undefined });
    let res;
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: {
          ...(merchantToken ? { "X-Merchant-Token": merchantToken } : {}),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      this.onHttp({ response: `${method} ${path}`, error: String(e?.message ?? e) });
      const viaProxy = this.baseUrl !== KLEARLY_API_URL;
      throw new KlearlyError(
        viaProxy ? "Impossibile contattare il proxy Klearly (controlla la connessione)" : "Impossibile contattare Klearly (rete o blocco CORS del browser)",
        { network: true },
      );
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    this.onHttp({ response: `${method} ${path}`, status: res.status, body: data });
    if (!res.ok) {
      const msg =
        res.status === 401 || res.status === 403 ? "Token del commerciante non valido o non configurato nel proxy" :
        res.status === 404 ? "Risorsa non trovata (controlla Terminal ID)" :
        `Errore Klearly (HTTP ${res.status})${detail(data)}`;
      throw new KlearlyError(msg, { status: res.status, body: data });
    }
    return data;
  }

  /** Elenco dispositivi dell'account. */
  async listTerminals() {
    const data = await this.#request("GET", "/terminals");
    return { terminals: extractTerminals(data), raw: data };
  }

  // ---------- Interfaccia POS ----------
  async status() {
    try {
      const { terminalId } = this.getSettings();
      const { terminals: list } = await this.listTerminals();
      const found = list.some((d) => d.deviceId === String(terminalId));
      return {
        command: "STATUS",
        result: found ? "OK" : "ERROR",
        message: found ? "Terminale raggiungibile" : "Terminal ID non presente tra i dispositivi dell'account",
        mode: "KLEARLY",
        terminalId,
        terminals: list.length,
        busy: !!this.active,
      };
    } catch (e) {
      return { command: "STATUS", result: "ERROR", message: e.message, mode: "KLEARLY", busy: !!this.active };
    }
  }

  async purchase(req, onEvent = () => {}) {
    return this.#run(req, "sale", "PURCHASE", onEvent);
  }

  /** Storno = Create Payment Session con transactionType refund. */
  async void(req, onEvent = () => {}) {
    if (!req.originalSaleId) return this.#reply(req, "VOID", "ERROR", "Vendita originale non identificata (originalSaleId mancante)");
    return this.#run(req, "refund", "VOID", onEvent);
  }

  abort() {
    const active = this.active;
    if (!active) return;
    active.aborted = true;
    if (active.paymentId) this.#sendAbort(active);
  }

  // ---------- Interni ----------
  async #run(req, transactionType, command, onEvent) {
    if (this.active) return this.#reply(req, command, "BUSY", "Operazione già in corso");
    const { terminalId } = this.getSettings();
    if (!terminalId) return this.#reply(req, command, "ERROR", "Terminal ID non configurato");
    if (!Number.isInteger(req.amountCents) || req.amountCents <= 0)
      return this.#reply(req, command, "ERROR", "Importo non valido");

    this.active = { paymentId: null, aborted: false };
    try {
      onEvent({ stage: "WAIT_CARD", message: "Invio al terminale…" });
      const body = { transactionType, amount: req.amountCents, deviceId: terminalId };
      if (transactionType === "refund") body.originalSaleId = req.originalSaleId;
      if (transactionType === "sale") {
        if (req.tipCents > 0) body.tip = req.tipCents;
        if (req.discountCents > 0) body.discount = req.discountCents;
      }
      const created = await this.#request("POST", "/payments/sessions", { body });
      const paymentId = created?.paymentId;
      if (!paymentId) return this.#reply(req, command, "ERROR", "Risposta senza paymentId", { raw: created });
      this.active.paymentId = paymentId;
      if (this.active.aborted) await this.#sendAbort(this.active);
      return await this.#poll(req, command, paymentId, onEvent);
    } catch (e) {
      const extra = { raw: e.body ?? undefined };
      if (this.active?.paymentId) extra.paymentId = this.active.paymentId;
      return this.#reply(req, command, "ERROR", e.message, extra);
    } finally {
      this.active = null;
    }
  }

  async #poll(req, command, paymentId, onEvent) {
    const active = this.active;
    const deadline = Date.now() + this.timeoutMs;
    let graceUntil = null;
    let consecutiveErrors = 0;
    let lastStatus = null;

    for (;;) {
      let s = null;
      try {
        s = await this.#request("GET", `/payments/sessions/${encodeURIComponent(paymentId)}`);
        consecutiveErrors = 0;
      } catch (e) {
        // Errori di autorizzazione: inutile insistere. Errori di rete: si riprova, il pagamento potrebbe essere vivo.
        if (e.status && e.status < 500) throw e;
        if (++consecutiveErrors >= 5)
          return this.#reply(req, command, "UNKNOWN", "Esito non verificabile: controlla il pagamento sul terminale o in Klearly", { paymentId });
      }

      const status = normalizeStatus(s?.status);
      const shown = status ?? (s?.status ? String(s.status) : null);
      if (shown && shown !== lastStatus) {
        lastStatus = shown;
        const low = shown.toLowerCase();
        if (low === "initiated") onEvent({ stage: "WAIT_CARD", message: "Pagamento inviato al terminale" });
        else if (low === "processing") onEvent({ stage: "READING", message: "Passaggio carta sul POS…" });
        else if (!status) onEvent({ stage: "AUTHORIZING", message: `Stato: ${shown}` });
      }
      if (status) return this.#final(req, command, paymentId, { ...s, status });

      // Annullo accettato da Klearly ma stato finale non ancora arrivato: non restiamo appesi.
      if (active?.abortAckAt && Date.now() - active.abortAckAt > this.abortGraceMs)
        return this.#reply(req, command, "ABORTED", "Annullamento inviato (stato finale non confermato): controlla sul POS", { paymentId, raw: s });

      if (graceUntil === null && Date.now() > deadline) {
        onEvent({ stage: "AUTHORIZING", message: "Nessun esito: annullamento in corso…" });
        await this.#abortRemote(paymentId).catch(() => {});
        graceUntil = Date.now() + 15_000;
      }
      if (graceUntil !== null && Date.now() > graceUntil)
        return this.#reply(req, command, "TIMEOUT", "Esito non confermato: verifica sul terminale prima di riprovare", { paymentId });

      await sleep(this.pollMs);
    }
  }

  /** Invia l'annullo e ricorda quando Klearly l'ha accettato. */
  async #sendAbort(active) {
    try {
      await this.#abortRemote(active.paymentId);
      active.abortAckAt ??= Date.now();
    } catch { /* il polling continua fino a uno stato finale */ }
  }

  #abortRemote(paymentId) {
    return this.#request("PUT", `/payments/sessions/abort/${encodeURIComponent(paymentId)}`);
  }

  #final(req, command, paymentId, s) {
    const refund = command === "VOID";
    const map = {
      Successful: ["APPROVED", refund ? "Storno eseguito" : "Pagamento approvato"],
      Failed: ["DECLINED", refund ? "Storno rifiutato" : "Transazione rifiutata"],
      Aborted: ["ABORTED", "Operazione annullata"],
      FailedInitiating: ["ERROR", "Errore nell'avvio sul terminale: verifica il dispositivo e riprova"],
      FailedAborting: ["ERROR", "Errore nell'annullamento: verifica lo stato sul dispositivo"],
    };
    const [result, message] = map[s.status];
    return this.#reply(req, command, result, message, { paymentId, klearlyStatus: s.status, raw: s });
  }

  #reply(req, command, result, message, extra = {}) {
    return {
      command,
      result,
      message,
      transactionId: req.transactionId,
      amountCents: req.amountCents,
      currency: req.currency ?? "EUR",
      terminalId: this.getSettings().terminalId,
      timestamp: new Date().toISOString(),
      ...extra,
    };
  }
}
