import { saveManager } from '../game/save.js';

// Passo 1: Classifica locale top 10 per modalità
export function recordLocalLeaderboardEntry({ mode, meters, score }) {
  const lb = saveManager.data.leaderboard;
  if (!lb[mode]) lb[mode] = [];
  const today = new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
  lb[mode].push({ meters, score, date: today, ts: Date.now() });
  lb[mode].sort((a, b) => b.score - a.score || b.meters - a.meters);
  lb[mode] = lb[mode].slice(0, 10);
  saveManager.save();
}

export function getLocalLeaderboard(mode) {
  return saveManager.data.leaderboard[mode] || [];
}

// Passo 2 (Predisposizione interfaccia futura — NON attiva senza conferma esplicita)
export const RemoteLeaderboardAdapter = {
  enabled: false,
  async submitScore(_payload) {
    // Da collegare solo dopo approvazione su privacy/anti-cheat
    return { ok: false, reason: 'disabled' };
  },
  async fetchTop(_mode) {
    return [];
  },
};
