// Interruttori delle novità della Fase 10 (Parte C).
// In produzione valgono sempre e solo i valori predefiniti;
// in sviluppo (?debug=1) si possono sovrascrivere in 'tower_varianti_debug'.

const CHIAVE_DEBUG = 'tower_varianti_debug';

export const VARIANTI_PREDEFINITE = Object.freeze({
  camera: 'C', // 'attuale' | 'B' | 'C' (C rispetta tutti gli obiettivi D2.3)
  avvisiCompatti: true,
  minaccia: true,
  furia: true,
  bersaglio: true,
  ripartenzaRapida: true,
  spigoloCostante: true,
  zonaPerfettaLarga: true,
  tettoRifugioElastico: true,
});

function caricaVarianti() {
  const base = { ...VARIANTI_PREDEFINITE };
  if (!import.meta.env?.DEV || typeof localStorage === 'undefined') {
    return base;
  }
  try {
    const raw = localStorage.getItem(CHIAVE_DEBUG);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      if (parsed.camera === 'attuale' || parsed.camera === 'B' || parsed.camera === 'C') {
        base.camera = parsed.camera;
      }
      for (const k of ['avvisiCompatti', 'minaccia', 'furia', 'bersaglio', 'ripartenzaRapida', 'spigoloCostante', 'zonaPerfettaLarga', 'tettoRifugioElastico']) {
        if (typeof parsed[k] === 'boolean') base[k] = parsed[k];
      }
    }
  } catch {
    // Ignora errori di parsing in debug
  }
  return base;
}

export const varianti = caricaVarianti();

export function impostaVarianteDebug(chiave, valore) {
  if (!import.meta.env?.DEV) return;
  if (!(chiave in VARIANTI_PREDEFINITE)) return;
  varianti[chiave] = valore;
  try {
    localStorage.setItem(CHIAVE_DEBUG, JSON.stringify(varianti));
  } catch {
    // Ignora
  }
}

export function ripristinaVariantiDebug() {
  if (!import.meta.env?.DEV) return;
  Object.assign(varianti, VARIANTI_PREDEFINITE);
  try {
    localStorage.removeItem(CHIAVE_DEBUG);
  } catch {
    // Ignora
  }
}

export function descriviVarianti() {
  const cam = varianti.camera === 'attuale' ? 'A' : varianti.camera;
  const b = (v) => (v ? '1' : '0');
  return `cam${cam}-avv${b(varianti.avvisiCompatti)}-min${b(varianti.minaccia)}-fur${b(varianti.furia)}-ber${b(varianti.bersaglio)}-rip${b(varianti.ripartenzaRapida)}-spi${b(varianti.spigoloCostante)}-zp${b(varianti.zonaPerfettaLarga)}-tet${b(varianti.tettoRifugioElastico)}`;
}
