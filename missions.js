import { completeMission } from './game.js';
import { findLocation } from './locations.js';

export function missionProgress(player) {
  const total = player?.missions?.length || 0;
  const completed = player?.missions?.filter((mission) => mission.status === 'completed').length || 0;
  return { completed, total, percent: total ? Math.round((completed / total) * 100) : 0 };
}

export function verifyMissionScan(state, playerId, missionId, token) {
  const player = state.participants?.[playerId];
  const mission = player?.missions?.find((item) => item.id === missionId);
  if (!player || !mission) return { ok: false, message: 'Missão não encontrada.' };
  const location = findLocation(mission.locationId);
  if (!location || !location.active) return { ok: false, message: 'Este local não está ativo nesta operação.' };
  const code = String(token || '').trim();
  if (location.qrToken !== code && location.id !== code) return { ok: false, message: 'Código incorreto para esta missão. A missão continua pendente.' };
  return completeMission(state, playerId, missionId, location.id);
}

export function missionLocationName(mission) {
  return findLocation(mission.locationId)?.name || 'LOCAL DESCONHECIDO';
}
