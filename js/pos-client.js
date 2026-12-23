// Livello di astrazione tra la cassa e il POS.
// Oggi: solo simulatore. Domani: BridgePos (HTTP verso un bridge locale che
// parla il protocollo del terminale reale). La cassa non deve cambiare.
import { SimulatedPos } from "./pos-simulator.js";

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

  async void(req) {
    this.#log("ECR → POS", { command: "VOID", ...req });
    const res = await this.pos.void(req);
    this.#log("POS → ECR", res);
    return res;
  }

  abort() {
    this.#log("ECR → POS", { command: "ABORT" });
    this.pos.abort();
  }
}

export function createSimulatedClient(onLog, options) {
  const sim = new SimulatedPos(options);
  return { client: new PosClient(sim, onLog), sim };
}
