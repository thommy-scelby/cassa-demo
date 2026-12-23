# Cassa Demo

Gestionale di cassa finto che simula il pagamento con carta tramite un POS simulato.
Sito statico (HTML + JS senza build), pensato per GitHub Pages. **Nessun pagamento reale.**

## Provarlo in locale

I moduli ES non funzionano da `file://`, serve un server statico:

```bash
python3 -m http.server 8080   # poi apri http://localhost:8080
node --test            # test del simulatore e del carrello
```

## Pubblicarlo su GitHub

1. Crea un repository e carica questi file sul branch `main`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Ad ogni push il workflow esegue i test e pubblica il sito.

## Struttura

| File | Ruolo |
| --- | --- |
| `js/cart.js` | Prodotti, carrello, IVA (importi in centesimi) |
| `js/pos-simulator.js` | POS finto: attesa carta, PIN, autorizzazione, storno, annullo; esiti configurabili |
| `js/pos-client.js` | Interfaccia tra cassa e POS + log dei messaggi |
| `js/app.js` | Interfaccia, flusso di pagamento, registro vendite, ricevuta |

## Verso l'integrazione reale

La cassa parla solo con `PosClient` (`status`, `purchase`, `void`, `abort`).
Per il terminale vero basterà aggiungere un'implementazione con la stessa interfaccia,
che chiami un bridge locale (un browser non apre socket TCP verso un POS in LAN).
I messaggi attuali sono d'esempio, non il protocollo reale.
