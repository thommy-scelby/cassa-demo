import { locale } from "./i18n.js";
// Logica del carrello. Tutti gli importi in centesimi (interi) per evitare errori di arrotondamento.
// Per ora ogni articolo costa 15 centesimi (minimo accettato da Klearly) (prova su terminale reale).

export const VAT_RATE = 22; // IVA % (prezzi IVA inclusa)

export const CATEGORIES = [
  { id: "caffetteria", name: "Caffetteria", color: "#b45309" },
  { id: "cucina", name: "Cucina", color: "#dc2626" },
  { id: "bevande", name: "Bevande", color: "#0284c7" },
  { id: "menu", name: "Menù", color: "#7c3aed" },
];

export const PRODUCTS = [
  { id: "caffe", name: "Caffè", price: 15, cat: "caffetteria" },
  { id: "cappuccino", name: "Cappuccino", price: 15, cat: "caffetteria" },
  { id: "cornetto", name: "Cornetto", price: 15, cat: "caffetteria" },
  { id: "panino", name: "Panino", price: 15, cat: "cucina" },
  { id: "insalata", name: "Insalata", price: 15, cat: "cucina" },
  { id: "pizza", name: "Pizza", price: 15, cat: "cucina" },
  { id: "acqua", name: "Acqua 0,5L", price: 15, cat: "bevande" },
  { id: "vino", name: "Bottiglia di vino", price: 15, cat: "bevande" },
  { id: "menu", name: "Menù degustazione", price: 15, cat: "menu" },
];

export class Cart {
  constructor() {
    this.lines = new Map(); // productId -> qty
  }
  add(id) { this.lines.set(id, (this.lines.get(id) ?? 0) + 1); }
  remove(id) {
    const q = (this.lines.get(id) ?? 0) - 1;
    q > 0 ? this.lines.set(id, q) : this.lines.delete(id);
  }
  clear() { this.lines.clear(); }
  get isEmpty() { return this.lines.size === 0; }
  items() {
    return [...this.lines].map(([id, qty]) => {
      const p = PRODUCTS.find((x) => x.id === id);
      return { ...p, qty, total: p.price * qty };
    });
  }
  get totalCents() { return this.items().reduce((s, i) => s + i.total, 0); }
  get vatCents() { return Math.round(this.totalCents - this.totalCents / (1 + VAT_RATE / 100)); }
  get netCents() { return this.totalCents - this.vatCents; }
}

export const eur = (cents) =>
  new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR" }).format(cents / 100);
