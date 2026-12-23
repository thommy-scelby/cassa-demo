// Client per le API Klearly "POS to App". Stessa interfaccia del simulatore:
//   status(), purchase(req, onEvent), void(req), abort()
// Endpoint (documento "Recap integrazione tecnica"):
//   GET  /terminals                          elenco dispositivi (deviceId)
//   POST /payments/sessions                  transactionType "sale" / "refund" (minuscolo!) -> paymentId
//   GET  /payments/sessions/{paymentId}      status (polling)
//   PUT  /payments/sessions/abort/{paymentId} annulla
// Ogni chiamata porta l'header X-Merchant-Token. AMBIENTE: PRODUZIONE (pagamenti reali).

export const KLEARLY_BASE_URL = "https://api.partner.klearly.eu";

export const FINAL_STATUSES = new Set(["Successful", "Failed", "Aborted", "FailedInitiating", "FailedAborting"]);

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
  constructor({ getSettings, baseUrl, fetchImpl, pollMs = 1000, timeoutMs = 180_000, onHttp = () => {} }) {
    this.getSettings = getSettings;
    this.fixedBase = baseUrl?.replace(/\/$/, "");
    this.fetchImpl = fetchImpl ?? ((...a) => globalThis.fetch(...a));
    this.pollMs = pollMs;
    this.timeoutMs = timeoutMs;
    this.onHttp = onHttp;
    this.active = null; // { paymentId, aborted }
  }

  /** Proxy impostato dall'utente (per il CORS) oppure host di produzione diretto. */
  get baseUrl() {
    return this.fixedBase ?? ((this.getSettings().proxyUrl || "").replace(/\/+$/, "") || KLEARLY_BASE_URL);
  }

  // ---------- HTTP ----------
  async #request(method, path, { body, token } = {}) {
    const merchantToken = token ?? this.getSettings().merchantToken;
    if (!merchantToken) throw new KlearlyError("X-Merchant-Token non configurato");
    this.onHttp({ request: `${method} ${path}`, body: body ?? undefined });
    let res;
    try {
      res = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: { "X-Merchant-Token": merchantToken, "Content-Type": "application/json", Accept: "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      this.onHttp({ response: `${method} ${path}`, error: String(e?.message ?? e) });
      const viaProxy = this.baseUrl !== KLEARLY_BASE_URL;
      throw new KlearlyError(
        viaProxy ? "Impossibile contattare il proxy (controlla l'URL e la rete)" : "Impossibile contattare Klearly (rete o blocco CORS del browser)",
        { network: true },
      );
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    this.onHttp({ response: `${method} ${path}`, status: res.status, body: data });
    if (!res.ok) {
      const msg =
        res.status === 401 || res.status === 403 ? "Token non valido o non autorizzato" :
        res.status === 404 ? "Risorsa non trovata (controlla Terminal ID)" :
        `Errore Klearly (HTTP ${res.status})`;
      throw new KlearlyError(msg, { status: res.status, body: data });
    }
    return data;
  }

  /** Elenco dispositivi. Si può passare un token non ancora salvato. */
  async listTerminals(token) {
    const data = await this.#request("GET", "/terminals", { token });
    return Array.isArray(data) ? data : [];
  }

  // ---------- Interfaccia POS ----------
  async status() {
    try {
      const { terminalId } = this.getSettings();
      const list = await this.listTerminals();
      const found = list.some((d) => d.deviceId === terminalId);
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
    return this.#run(req, "refund", "VOID", onEvent);
  }

  abort() {
    if (!this.active) return;
    this.active.aborted = true;
    if (this.active.paymentId) this.#abortRemote(this.active.paymentId).catch(() => {});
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
      if (transactionType === "sale") {
        if (req.tipCents > 0) body.tip = req.tipCents;
        if (req.discountCents > 0) body.discount = req.discountCents;
      }
      const created = await this.#request("POST", "/payments/sessions", { body });
      const paymentId = created?.paymentId;
      if (!paymentId) return this.#reply(req, command, "ERROR", "Risposta senza paymentId", { raw: created });
      this.active.paymentId = paymentId;
      if (this.active.aborted) await this.#abortRemote(paymentId).catch(() => {});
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

      const status = s?.status;
      if (status && status !== lastStatus) {
        lastStatus = status;
        if (status === "Initiated") onEvent({ stage: "WAIT_CARD", message: "Pagamento inviato al terminale" });
        else if (status === "Processing") onEvent({ stage: "READING", message: "Passaggio carta sul POS…" });
      }
      if (FINAL_STATUSES.has(status)) return this.#final(req, command, paymentId, s);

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
