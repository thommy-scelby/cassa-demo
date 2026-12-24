// Icone minimal (linee) per i prodotti. SVG statici e fidati: nessun dato dell'utente.
const S = (body) =>
  `<svg viewBox="0 0 48 48" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  caffe: S('<path d="M10 20h24v8a10 10 0 0 1-10 10h-4a10 10 0 0 1-10-10z"/><path d="M34 22h2a5 5 0 0 1 0 10h-3"/><path d="M17 8c-2 2 2 4 0 7M23 8c-2 2 2 4 0 7M29 8c-2 2 2 4 0 7"/>'),
  cappuccino: S('<path d="M10 18h26v9a11 11 0 0 1-11 11h-4a11 11 0 0 1-11-11z"/><path d="M36 21h1.5a4.5 4.5 0 0 1 0 9H34"/><path d="M6 42h36"/><path d="M23 27c-1.6-2-4.5-.2-3 2l3 3 3-3c1.5-2.2-1.4-4-3-2z"/>'),
  cornetto: S('<path d="M6 31c1-9 8-16 18-16s17 7 18 16c-3 1.5-6 .5-8-2-2 2.500-5 3.500-10 3.500S16 31.500 14 29c-2 2.500-5 3.500-8 2z"/><path d="M17 18l3 9M31 18l-3 9M24 15v13"/>'),
  panino: S('<path d="M7 23c0-8 7-13 17-13s17 5 17 13z"/><path d="M7 27c3.500 3 7-2 10.500 0s7-2 10.500 0 7-2 10.500 0"/><path d="M9 32h30v3a5 5 0 0 1-5 5H14a5 5 0 0 1-5-5z"/>'),
  insalata: S('<path d="M6 26h36a18 13 0 0 1-36 0z"/><path d="M14 26c-1-6 4-9 8-6 1-5 8-6 10-1 4-1 7 2 6 7"/><circle cx="24" cy="23" r="2"/>'),
  pizza: S('<path d="M24 43L8 13a40 40 0 0 1 32 0z"/><path d="M10 17.500a36 36 0 0 1 28 0"/><circle cx="20" cy="22" r="2.200"/><circle cx="29" cy="24" r="2.200"/><circle cx="24" cy="33" r="2.200"/>'),
  acqua: S('<path d="M24 6c-7 10-12 16-12 23a12 12 0 0 0 24 0c0-7-5-13-12-23z"/><path d="M18 31a6 6 0 0 0 5 5"/>'),
  vino: S('<path d="M21 5h6v9c0 3 5 5 5 11v16a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V25c0-6 5-8 5-11z"/><path d="M16 30h16v8H16z"/>'),
  menu: S('<circle cx="24" cy="24" r="11"/><circle cx="24" cy="24" r="6"/><path d="M6 8v8a2.500 2.500 0 0 0 5 0V8M8.500 8v8M8.500 18.500V40"/><path d="M41 8c-3 3-3 9-3 14h3V40"/>'),
};
