// Simulatore di un terminale POS. Nessuna rete, nessuna carta vera.
// Espone la stessa interfaccia che avrà il client reale (vedi pos-client.js):
//   status(), purchase(req, onEvent), void(req), abort()
// I messaggi sono ispirati a uno "scambio importo" ECR -> POS, ma NON sono
// il protocollo reale: verranno sostituiti quando avremo la specifica.

const SCHEMES = [
  { scheme: "VISA", bin: "4539" },
  { scheme: "MASTERCARD", bin: "5412" },
  { scheme: "MAESTRO", bin: "6759" },
  { scheme: "AMEX", bin: "3714" },
];

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new Error("ABORTED"));
    });
  });

const rnd = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class SimulatedPos {
  /**
   * @param {object} opts
   * @param {string} [opts.outcome]  APPROVED | DECLINED | INSUFFICIENT_FUNDS | TIMEOUT | PIN_WRONG
   * @param {number} [opts.speed]    moltiplicatore dei tempi (1 = normale, 0 = istantaneo)
   * @param {number} [opts.pinThresholdCents] sopra questa soglia chiede il PIN
   */
  constructor({ outcome = "APPROVED", speed = 1, pinThresholdCents = 5000 } = {}) {
    this.outcome = outcome;
    this.speed = speed;
    this.pinThresholdCents = pinThresholdCents;
    this.terminalId = "SIM-" + rnd(6);
    this.stan = 0;
    this.history = new Map(); // transactionId -> risposta
    this.controller = null;
  }

  async status() {
    return { command: "STATUS", result: "OK", terminalId: this.terminalId, mode: "SIMULATED", busy: !!this.controller };
  }

  abort() {
    this.controller?.abort();
  }

  async purchase(req, onEvent = () => {}) {
    if (this.controller) return this.#reply(req, "BUSY", "Terminale occupato");
    if (!Number.isInteger(req.amountCents) || req.amountCents <= 0)
      return this.#reply(req, "ERROR", "Importo non valido");

    this.controller = new AbortController();
    const { signal } = this.controller;
    const t = (ms) => sleep(ms * this.speed, signal);
    const card = this.#fakeCard();

    try {
      onEvent({ stage: "WAIT_CARD", message: "Avvicina, inserisci o striscia la carta" });
      await t(1800);
      onEvent({ stage: "READING", message: "Lettura carta…", card: { scheme: card.scheme, maskedPan: card.maskedPan } });
      await t(900);

      const needsPin = req.amountCents > this.pinThresholdCents || card.scheme === "MAESTRO";
      if (needsPin) {
        onEvent({ stage: "PIN", message: "Inserire il PIN" });
        await t(1500);
        if (this.outcome === "PIN_WRONG") return this.#reply(req, "DECLINED", "PIN errato", { card, declineCode: "55" });
      }

      onEvent({ stage: "AUTHORIZING", message: "Autorizzazione in corso…" });
      await t(1600);

      switch (this.outcome) {
        case "TIMEOUT":
          await t(3000);
          return this.#reply(req, "TIMEOUT", "Nessuna risposta dall'host", { card });
        case "DECLINED":
          return this.#reply(req, "DECLINED", "Operazione rifiutata", { card, declineCode: "05" });
        case "INSUFFICIENT_FUNDS":
          return this.#reply(req, "DECLINED", "Fondi insufficienti", { card, declineCode: "51" });
        default: {
          const res = this.#reply(req, "APPROVED", "Pagamento approvato", { card, authCode: rnd(6) });
          this.history.set(req.transactionId, res);
          return res;
        }
      }
    } catch (e) {
      if (e.message === "ABORTED") return this.#reply(req, "ABORTED", "Operazione annullata", { card });
      throw e;
    } finally {
      this.controller = null;
    }
  }

  async void(req) {
    await sleep(700 * this.speed);
    const original = this.history.get(req.transactionId);
    if (!original) return this.#reply(req, "ERROR", "Transazione originale non trovata", { command: "VOID" });
    if (original.voided) return this.#reply(req, "ERROR", "Già stornata", { command: "VOID" });
    original.voided = true;
    return this.#reply(req, "APPROVED", "Storno eseguito", { command: "VOID", amountCents: original.amountCents, card: original.card });
  }

  #fakeCard() {
    const s = pick(SCHEMES);
    return { scheme: s.scheme, maskedPan: `${s.bin} **** **** ${rnd(4)}`, entryMode: pick(["CONTACTLESS", "CHIP", "CONTACTLESS"]) };
  }

  #reply(req, result, message, extra = {}) {
    return {
      command: extra.command ?? "PURCHASE",
      result,
      message,
      transactionId: req.transactionId,
      amountCents: req.amountCents,
      currency: req.currency ?? "EUR",
      terminalId: this.terminalId,
      stan: String(++this.stan).padStart(6, "0"),
      rrn: rnd(12),
      timestamp: new Date().toISOString(),
      ...extra,
    };
  }
}
