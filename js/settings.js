// Impostazioni di collegamento a Klearly: X-Merchant-Token e Terminal ID.
// Il token NON è mai nel codice né nel repository: lo inserisce l'utente nel browser.
// Per impostazione predefinita resta solo nella scheda aperta (sessionStorage);
// con "Ricorda" viene salvato nel browser (localStorage).

const KEY = "cassa-demo:klearly";

export const EMPTY = Object.freeze({ merchantToken: "", terminalId: "", proxyUrl: "" });

export function validate({ merchantToken = "", terminalId = "", proxyUrl = "" }) {
  const errors = {};
  const token = merchantToken.trim();
  const terminal = terminalId.trim();
  const proxy = proxyUrl.trim().replace(/\/+$/, "");
  if (proxy) {
    try {
      if (new URL(proxy).protocol !== "https:") errors.proxyUrl = "L'URL deve iniziare con https://";
    } catch {
      errors.proxyUrl = "URL non valido";
    }
  }
  if (!token) errors.merchantToken = "Inserisci il token";
  else if (/\s/.test(token)) errors.merchantToken = "Il token non può contenere spazi";
  if (!terminal) errors.terminalId = "Inserisci il Terminal ID";
  else if (/\s/.test(terminal)) errors.terminalId = "Il Terminal ID non può contenere spazi";
  return { ok: Object.keys(errors).length === 0, errors, value: { merchantToken: token, terminalId: terminal, proxyUrl: proxy } };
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
    const raw = store.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : null;
  } catch {
    return null; // storage non disponibile o dati corrotti
  }
}

/** @returns {{settings: {merchantToken:string, terminalId:string}, remembered: boolean}} */
export function loadSettings() {
  const local = read(globalThis.localStorage ?? { getItem: () => null });
  if (local) return { settings: local, remembered: true };
  const session = read(globalThis.sessionStorage ?? { getItem: () => null });
  return { settings: session ?? { ...EMPTY }, remembered: false };
}

export function saveSettings(settings, remember) {
  const data = JSON.stringify(settings);
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    (remember ? localStorage : sessionStorage).setItem(KEY, data);
    return true;
  } catch {
    return false; // le impostazioni restano comunque in memoria per questa sessione
  }
}

export function clearSettings() {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch { /* ignora */ }
}
