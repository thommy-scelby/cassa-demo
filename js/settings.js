// Impostazioni di collegamento a Klearly: X-Merchant-Token e Terminal ID.
// Il token NON è mai nel codice né nel repository: lo inserisce l'utente nelle Impostazioni
// e viene salvato sempre nel browser (localStorage).

const KEY = "cassa-demo:klearly";

export const EMPTY = Object.freeze({ merchantToken: "", terminalId: "" });

export function validate({ merchantToken = "", terminalId = "" }) {
  const errors = {};
  const token = merchantToken.trim();
  const terminal = terminalId.trim();
  if (!token) errors.merchantToken = "Inserisci il token";
  else if (/\s/.test(token)) errors.merchantToken = "Il token non può contenere spazi";
  if (!terminal) errors.terminalId = "Inserisci il Terminal ID";
  else if (/\s/.test(terminal)) errors.terminalId = "Il Terminal ID non può contenere spazi";
  return { ok: Object.keys(errors).length === 0, errors, value: { merchantToken: token, terminalId: terminal } };
}

export const isConfigured = (s) => validate(s ?? EMPTY).ok;

export function maskToken(token = "") {
  if (!token) return "";
  return token.length <= 8 ? "•".repeat(token.length) : "••••" + token.slice(-4);
}

/** Header da aggiungere a ogni chiamata API. */
export const authHeaders = (s) => ({ "X-Merchant-Token": s.merchantToken });

function read(store) {
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return null;
    const { merchantToken = "", terminalId = "" } = JSON.parse(raw);
    return { merchantToken, terminalId };
  } catch {
    return null; // storage non disponibile o dati corrotti
  }
}

/** Legge le impostazioni salvate (accetta anche quelle della vecchia versione, in sessionStorage). */
export function loadSettings() {
  return read(globalThis.localStorage) ?? read(globalThis.sessionStorage) ?? { ...EMPTY };
}

/** Salva sempre nel browser. Restituisce false se il browser non lo permette. */
export function saveSettings(settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
    sessionStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

export function clearSettings() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch { /* ignora */ }
}
