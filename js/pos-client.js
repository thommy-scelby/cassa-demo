// Livello di astrazione tra la cassa e il POS.
// La cassa parla solo con questa interfaccia (status, purchase, void, abort).

/**
 * Avvolge un POS qualsiasi e registra ogni messaggio in un log osservabile.
 */
export class PosClient {
  constructor(pos, onLog = () => {}) {
    this.pos = pos;
    this.onLog = onLog;
  }

  #log(direction, payload) {
    this.onLog({ at: new Date(), direction, payload });
  }

  async status() {
    this.#log("ECR → POS", { command: "STATUS" });
    const res = await this.pos.status();
    this.#log("POS → ECR", res);
    return res;
  }

  async purchase(req, onEvent) {
    this.#log("ECR → POS", { command: "PURCHASE", ...req });
    const res = await this.pos.purchase(req, (e) => {
      this.#log("POS (evento)", e);
      onEvent?.(e);
    });
    this.#log("POS → ECR", res);
    return res;
  }

  async void(req, onEvent) {
    this.#log("ECR → POS", { command: "VOID", ...req });
    const res = await this.pos.void(req, (e) => {
      this.#log("POS (evento)", e);
      onEvent?.(e);
    });
    this.#log("POS → ECR", res);
    return res;
  }

  abort() {
    this.#log("ECR → POS", { command: "ABORT" });
    this.pos.abort();
  }
}
