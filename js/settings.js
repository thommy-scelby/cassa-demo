// Impostazioni: solo il Terminal ID (deviceId) del POS su cui inviare lo scambio importo.
// Il token del commerciante NON è qui: sta nel proxy (segreto Cloudflare) e non passa dal browser.
// Il Terminal ID è salvato sempre nel browser (localStorage).

const KEY = "cassa:klearly";
const LEGACY_KEYS = ["cassa-demo:klearly"]; // versioni precedenti: contenevano anche il token

export const EMPTY = Object.freeze({ terminalId: "" });

export function validate({ terminalId = "" }) {
  const errors = {};
  const terminal = terminalId.trim();
  if (!terminal) errors.terminalId = "Inserisci il Terminal ID";
  else if (/\s/.test(terminal)) errors.terminalId = "Il Terminal ID non può contenere spazi";
  return { ok: Object.keys(errors).length === 0, errors, value: { terminalId: terminal } };
}

export const isConfigured = (s) => validate(s ?? EMPTY).ok;

/** Elimina dal browser i dati delle versioni precedenti (compreso un eventuale token salvato). */
export function removeLegacyData() {
  try {
    for (const k of LEGACY_KEYS) { localStorage.removeItem(k); sessionStorage.removeItem(k); }
    localStorage.removeItem("cassa-demo:sales");
  } catch { /* ignora */ }
}

/** Legge le impostazioni salvate. */
export function loadSettings() {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const { terminalId = "" } = JSON.parse(raw);
    return { terminalId };
  } catch {
    return { ...EMPTY };
  }
}

/** Salva sempre nel browser. Restituisce false se il browser non lo permette. */
export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ terminalId: settings.terminalId }));
    return true;
  } catch {
    return false;
  }
}

export function clearSettings() {
  try { localStorage.removeItem(KEY); } catch { /* ignora */ }
}
