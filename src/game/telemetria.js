// Statistiche anonime (Parte B): nessun identificativo, nessun dato personale,
// nessun invio durante la partita e spegnibile dalle Impostazioni.
import { saveManager } from './save.js';
import { getTodayKey } from './missions.js';
import { descriviVarianti } from './varianti.js';

const MAX_BUFFER = 200;
const INTERVALLO_INVIO_MS = 10000;
const MAX_CORPO_BYTES = 58000; // Limite keepalive browser: 64 KB
const IN_SVILUPPO = Boolean(import.meta.env?.DEV);

const inizioSessioneMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
const storico = [];
const codaInvio = [];
let ultimoInvioMs = 0;

export function telemetriaAttiva() {
  return saveManager.data?.telemetria?.attiva !== false;
}

export function svuotaBufferTelemetria() {
  storico.length = 0;
  codaInvio.length = 0;
}

function parseGiornoUtcMs(chiave) {
  if (!chiave || typeof chiave !== 'string') return NaN;
  const parti = chiave.split('-').map(Number);
  if (parti.length !== 3 || parti.some(Number.isNaN)) return NaN;
  return Date.UTC(parti[0], parti[1] - 1, parti[2]);
}

/**
 * Aggiorna le date locali per il calcolo dei ritorni (D1/D7) senza identificativi.
 * Ritorna { primaApertura, primaAperturaDelGiorno, giorniDallaPrimaApertura }.
 */
export function aggiornaStatoAperture() {
  const oggi = getTodayKey(0);
  if (!saveManager.data.telemetria) {
    saveManager.data.telemetria = { attiva: true, primaApertura: '', ultimoGiornoAperto: '' };
  }
  const tel = saveManager.data.telemetria;
  let primaApertura = false;
  if (!tel.primaApertura) {
    tel.primaApertura = oggi;
    // Chi aveva già giocato prima dell'introduzione della telemetria usa oggi come approssimazione
    primaApertura = (saveManager.data.stats?.gamesPlayed || 0) === 0;
  }
  const primaAperturaDelGiorno = tel.ultimoGiornoAperto !== oggi;
  tel.ultimoGiornoAperto = oggi;
  saveManager.save();

  const msPrima = parseGiornoUtcMs(tel.primaApertura);
  const msOggi = parseGiornoUtcMs(oggi);
  const giorniDallaPrimaApertura =
    Number.isFinite(msPrima) && Number.isFinite(msOggi)
      ? Math.max(0, Math.round((msOggi - msPrima) / 86400000))
      : 0;

  return {
    primaApertura,
    primaAperturaDelGiorno,
    giorniDallaPrimaApertura,
  };
}

export function getGiorniDallaPrimaApertura() {
  const tel = saveManager.data?.telemetria;
  if (!tel?.primaApertura) return 0;
  const msPrima = parseGiornoUtcMs(tel.primaApertura);
  const msOggi = parseGiornoUtcMs(getTodayKey(0));
  if (!Number.isFinite(msPrima) || !Number.isFinite(msOggi)) return 0;
  return Math.max(0, Math.round((msOggi - msPrima) / 86400000));
}

export function traccia(nome, dati = {}) {
  if (!telemetriaAttiva()) return;
  const adesso = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const evento = {
    nome,
    t: Math.max(0, Math.round(adesso - inizioSessioneMs)),
    versione: typeof __VERSIONE__ !== 'undefined' ? __VERSIONE__ : '1.0.0',
    varianti: descriviVarianti(),
    dati: dati && typeof dati === 'object' ? { ...dati } : {},
  };

  if (storico.length >= MAX_BUFFER) storico.shift();
  storico.push(evento);

  if (codaInvio.length >= MAX_BUFFER) codaInvio.shift();
  codaInvio.push(evento);
}

/**
 * Trasporto isolato per l'endpoint REST (es. Supabase):
 * invia un array di righe { versione, nome, dati } con keepalive.
 */
function inviaLotto(url, chiave, righe) {
  const body = JSON.stringify(righe);
  if (body.length > MAX_CORPO_BYTES) return false;
  const headers = {
    'Content-Type': 'application/json',
    Prefer: 'return=minimal',
  };
  if (chiave) {
    headers.apikey = chiave;
    headers.Authorization = `Bearer ${chiave}`;
  }
  try {
    fetch(url, {
      method: 'POST',
      keepalive: true,
      headers,
      body,
    }).catch(() => {
      // Se l'invio fallisce, gli eventi vengono scartati (nessuna coda persistente)
    });
    return true;
  } catch {
    return false;
  }
}

export function svuota(forza = false) {
  if (!telemetriaAttiva() || codaInvio.length === 0) return;
  const url = import.meta.env?.VITE_TELEMETRIA_URL;
  if (!url) return;

  const ora = Date.now();
  if (!forza && ora - ultimoInvioMs < INTERVALLO_INVIO_MS) return;
  ultimoInvioMs = ora;

  const chiave = import.meta.env?.VITE_TELEMETRIA_CHIAVE || '';
  const righe = [];
  let pesoStimato = 2; // "[]"

  while (codaInvio.length > 0) {
    const ev = codaInvio[0];
    const riga = {
      versione: ev.versione,
      nome: ev.nome,
      dati: {
        ...ev.dati,
        t: ev.t,
        varianti: ev.varianti,
      },
    };
    const jsonRiga = JSON.stringify(riga);
    const aggiunta = jsonRiga.length + (righe.length > 0 ? 1 : 0);
    if (pesoStimato + aggiunta > MAX_CORPO_BYTES) {
      if (righe.length === 0) {
        // Evento singolo troppo grande: scartalo per non bloccare la coda
        codaInvio.shift();
        continue;
      }
      break;
    }
    righe.push(riga);
    pesoStimato += aggiunta;
    codaInvio.shift();
  }

  if (righe.length > 0) {
    inviaLotto(url, chiave, righe);
  }
}

export function ultimiEventi() {
  return storico.slice();
}

if (IN_SVILUPPO && typeof window !== 'undefined') {
  window.__TOWER_TELEMETRIA__ = ultimiEventi;
}

// Invio alla chiusura/nascondimento della pagina, ignorando il limite di 10 s (registrato una sola volta)
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__TOWER_TELEMETRIA_CHIUSURA__) {
  window.__TOWER_TELEMETRIA_CHIUSURA__ = true;
  window.addEventListener('pagehide', () => svuota(true));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') svuota(true);
  });
}
