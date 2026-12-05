import { varianti } from './varianti.js';
import { saveManager } from './save.js';

// Metà larghezza della zona perfetta: la metà centrale della piattaforma, tra 0,45 e 0,70 m
export function raggioPerfetto(plat) {
  if (!varianti.zonaPerfettaLarga) return 0.35;
  const base = Math.min(0.7, Math.max(0.45, plat.halfWidth * 0.5));
  return base + (saveManager.data.settings.jumpAssist ? 0.1 : 0);
}
