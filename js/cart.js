// Logica del carrello. Tutti gli importi in centesimi (interi) per evitare errori di arrotondamento.

export const VAT_RATE = 22; // IVA % (prezzi IVA inclusa)

export const PRODUCTS = [
  { id: "caffe", name: "Caffè", price: 120, emoji: "☕" },
  { id: "cappuccino", name: "Cappuccino", price: 180, emoji: "🥛" },
  { id: "cornetto", name: "Cornetto", price: 150, emoji: "🥐" },
  { id: "panino", name: "Panino", price: 550, emoji: "🥪" },
  { id: "insalata", name: "Insalata", price: 790, emoji: "🥗" },
  { id: "pizza", name: "Pizza", price: 950, emoji: "🍕" },
  { id: "acqua", name: "Acqua 0,5L", price: 100, emoji: "💧" },
  { id: "vino", name: "Bottiglia di vino", price: 2400, emoji: "🍷" },
  { id: "menu", name: "Menù degustazione", price: 6500, emoji: "🍽️" },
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
  new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(cents / 100);
