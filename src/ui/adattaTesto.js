// Testi su una riga sola: se un'etichetta non entra, il carattere si riduce (fino al 72%)
// invece di andare a capo. Si richiama dopo aver disegnato una schermata visibile.

// Elementi dei menu che devono restare su una riga
export const SELETTORE_UNA_RIGA = [
  '.una-riga',
  '.home-best-mode',
  '.home-goal-txt b',
  '.home-goal-txt small',
  '.mode-hint',
  '.chest-slot-name',
  '.chest-slot small',
  '.missione-testo strong',
  '.missione-testo small',
  '.serie-head small',
  '.daily-card > small',
  '.bg-testo small',
  '.sh-intro',
  '.wardrobe-hero-info strong',
  '.wardrobe-hero-info small',
  '.skin-card strong',
  '.item-row strong',
  '.item-row small',
  '.upg-desc',
  '.traguardo-testo strong',
  '.traguardo-testo small',
  '.riga-stat span',
  '.rl',
  '.imp-elenco li',
  '.chest-hero-desc',
  '.checkpoint-card h2',
  '.checkpoint-desc',
  '.gameover-reason',
  '.gameover-record-line',
  '.pause-sub',
  '.pause-missione-testo strong',
].join(',');

const SCALA_MINIMA = 0.72;

export function adattaTesto(el) {
  el.style.fontSize = '';
  const larghezza = el.clientWidth;
  if (!larghezza || el.scrollWidth <= larghezza + 1) return;
  const base = parseFloat(window.getComputedStyle(el).fontSize) || 14;
  // 3% di margine: i decimali del font possono lasciare un pixel di troppo
  const scala = Math.max(SCALA_MINIMA, (larghezza / el.scrollWidth) * 0.97);
  el.style.fontSize = `${(base * scala).toFixed(1)}px`;
}

export function adattaTesti(radice) {
  if (!radice) return;
  const elementi = radice.querySelectorAll(SELETTORE_UNA_RIGA);
  for (let i = 0; i < elementi.length; i++) adattaTesto(elementi[i]);
}
