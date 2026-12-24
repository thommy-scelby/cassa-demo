# Cassa

Gestionale di cassa web (HTML + JS senza build) per GitHub Pages. I pagamenti con carta passano dalle API
Klearly **in produzione**: ogni pagamento è reale.

## Come funziona

La pagina non contiene credenziali. Chiama un proxy Cloudflare (`proxy/cloudflare-worker.js`) che aggiunge il
token del commerciante, salvato come segreto `MERCHANT_TOKEN`, e inoltra la richiesta a `api.partner.klearly.eu`.
Nelle Impostazioni si sceglie solo il POS (Terminal ID).

## Proxy Cloudflare

1. Worker → incolla `proxy/cloudflare-worker.js` → Deploy.
2. Settings → Variables and Secrets → aggiungi il segreto **`MERCHANT_TOKEN`** (token di produzione).
3. Facoltativo: aggiungi il segreto **`DEVICE_ID`**. Con questo valore il proxy accetta pagamenti solo per quel POS
   e non espone l'elenco dei terminali.

## Provarlo in locale

I moduli ES non funzionano da `file://`, serve un server statico:

```bash
python3 -m http.server 8080   # poi apri http://localhost:8080
node --test                   # test del client Klearly, del proxy e del carrello
```

## Pubblicarlo su GitHub

Carica i file sul branch `main`, poi Settings → Pages → Source: **GitHub Actions**.
Ad ogni push il workflow esegue i test e pubblica il sito.

## Struttura

| File | Ruolo |
| --- | --- |
| `js/cart.js` | Prodotti, carrello, IVA (importi in centesimi) |
| `js/icons.js` | Icone dei prodotti |
| `js/klearly-client.js` | Chiamate Klearly: pagamento, polling dello stato, annullo |
| `js/pos-client.js` | Interfaccia tra cassa e POS + log dei messaggi |
| `js/settings.js` | Salvataggio del Terminal ID nel browser |
| `js/app.js` | Interfaccia, flusso di pagamento, registro vendite, ricevuta |
| `proxy/cloudflare-worker.js` | Proxy CORS che aggiunge il token |
