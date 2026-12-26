const ROLE_LABELS = {
  killer: 'ASSASSINO',
  police: 'POLICIAL',
  survivor: 'SOBREVIVENTE'
};

export function roleLabel(role) {
  return ROLE_LABELS[role] || 'SOBREVIVENTE';
}

export function uid(prefix = 'id') {
  const random = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

export function roomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function validateConfig(config, activeLocationCount = 0) {
  const errors = [];
  const number = (key) => Number(config[key]);
  const participants = number('participants');
  const killers = number('killers');
  const police = number('police');
  const missionsPerPlayer = number('missionsPerPlayer');
  const minMissionsForVote = number('minMissionsForVote');
  const durationMinutes = number('durationMinutes');
  const discussionSeconds = number('discussionSeconds');
  const votingSeconds = number('votingSeconds');
  const collectiveGoal = number('collectiveGoal');
  const arrestsPerPolice = number('arrestsPerPolice');

  if (!Number.isInteger(participants) || participants < 4 || participants > 30) errors.push('Use entre 4 e 30 participantes.');
  if (!Number.isInteger(killers) || killers < 1) errors.push('A partida precisa de pelo menos 1 assassino.');
  if (!Number.isInteger(police) || police < 0) errors.push('A quantidade de policiais não pode ser negativa.');
  if (killers + police > participants) errors.push('Assassinos e policiais não podem superar o total de participantes.');
  if (!Number.isInteger(missionsPerPlayer) || missionsPerPlayer < 1) errors.push('Cada participante precisa de pelo menos 1 missão.');
  if (missionsPerPlayer > activeLocationCount) errors.push(`Cadastre ou selecione pelo menos ${missionsPerPlayer} locais ativos para distribuir as missões sem repetir local por pessoa.`);
  if (!Number.isInteger(minMissionsForVote) || minMissionsForVote < 0 || minMissionsForVote > missionsPerPlayer) errors.push('O mínimo de missões para votar deve estar entre 0 e o total de missões por pessoa.');
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0 || durationMinutes > 240) errors.push('A duração deve ficar entre 1 e 240 minutos.');
  if (!Number.isInteger(discussionSeconds) || discussionSeconds < 15 || discussionSeconds > 1800) errors.push('A discussão deve ficar entre 15 segundos e 30 minutos.');
  if (!Number.isInteger(votingSeconds) || votingSeconds < 15 || votingSeconds > 900) errors.push('A votação deve ficar entre 15 segundos e 15 minutos.');
  if (!Number.isInteger(collectiveGoal) || collectiveGoal < 1 || collectiveGoal > participants * missionsPerPlayer) errors.push('A meta coletiva deve ser possível dentro do total de missões da partida.');
  if (!Number.isInteger(arrestsPerPolice) || arrestsPerPolice < 0 || arrestsPerPolice > 10) errors.push('As prisões por policial devem ficar entre 0 e 10.');
  return errors;
}

export function buildRoles(config, random = Math.random) {
  const roles = [
    ...Array.from({ length: Number(config.killers) }, () => 'killer'),
    ...Array.from({ length: Number(config.police) }, () => 'police'),
    ...Array.from({ length: Number(config.participants) - Number(config.killers) - Number(config.police) }, () => 'survivor')
  ];
  return shuffle(roles, random);
}

export function distributeMissions(playerIds, locationIds, missionsPerPlayer, random = Math.random) {
  const assignments = {};
  const base = shuffle(locationIds, random);
  playerIds.forEach((playerId, playerIndex) => {
    const rotated = base.slice(playerIndex % Math.max(1, base.length)).concat(base.slice(0, playerIndex % Math.max(1, base.length)));
    const chosen = rotated.slice(0, missionsPerPlayer);
    assignments[playerId] = chosen.map((locationId, index) => ({
      id: uid(`mission${index + 1}`),
      locationId,
      status: 'pending',
      completedAt: null
    }));
  });
  return assignments;
}

export function makePlayerId(name, index) {
  const compact = String(name || `Participante ${index + 1}`).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || `jogador-${index + 1}`;
  return `${compact}-${index + 1}`;
}

export function createRoomState(config, playerNames, locationIds, now = Date.now(), random = Math.random) {
  const playerIds = playerNames.map((name, index) => makePlayerId(name, index));
  const participants = {};
  playerIds.forEach((playerId, index) => {
    participants[playerId] = {
      id: playerId,
      name: playerNames[index].trim() || `Participante ${index + 1}`,
      role: null,
      joined: false,
      alive: true,
      detained: false,
      completedMissions: 0,
      arrestsRemaining: 0,
      missions: [],
      lastNotice: null
    };
  });
  const state = {
    id: roomCode(),
    hostId: playerIds[0],
    config: { ...config, durationMinutes: Number(config.durationMinutes), durationMs: Number(config.durationMinutes) * 60 * 1000 },
    locationIds: [...locationIds],
    status: 'lobby',
    remainingMs: Number(config.durationMinutes) * 60 * 1000,
    startedAt: null,
    pausedAt: null,
    participants,
    meeting: null,
    winner: null,
    events: [{ id: uid('event'), type: 'room-created', actorId: playerIds[0], createdAt: now, payload: {} }],
    createdAt: now,
    updatedAt: now
  };
  return state;
}

export function startRoom(state, now = Date.now(), random = Math.random) {
  if (state.status !== 'lobby') return false;
  const playerIds = Object.keys(state.participants);
  const roles = buildRoles(state.config, random);
  const assignments = distributeMissions(playerIds, state.locationIds, Number(state.config.missionsPerPlayer), random);
  playerIds.forEach((playerId, index) => {
    const player = state.participants[playerId];
    player.role = roles[index];
    player.arrestsRemaining = roles[index] === 'police' ? Number(state.config.arrestsPerPolice) : 0;
    player.missions = assignments[playerId];
    player.alive = true;
    player.detained = false;
  });
  state.status = 'running';
  state.startedAt = now;
  state.updatedAt = now;
  addEvent(state, 'game-started', state.hostId, now, {});
  return true;
}

export function addEvent(state, type, actorId, now = Date.now(), payload = {}) {
  state.events = Array.isArray(state.events) ? state.events : [];
  state.events.push({ id: uid('event'), type, actorId, createdAt: now, payload });
  state.updatedAt = now;
}

export function tickRoom(state, now = Date.now()) {
  if (state.status !== 'running' || !state.startedAt) return state.remainingMs;
  const lastUpdate = state.updatedAt || state.startedAt;
  const elapsed = Math.max(0, now - lastUpdate);
  state.remainingMs = Math.max(0, state.remainingMs - elapsed);
  state.updatedAt = now;
  return state.remainingMs;
}

export function completeMission(state, playerId, missionId, locationId, now = Date.now()) {
  const player = state.participants?.[playerId];
  if (!player || !player.alive || state.status !== 'running') return { ok: false, message: 'Esta ação não está disponível agora.' };
  const mission = player.missions.find((item) => item.id === missionId);
  if (!mission || mission.status === 'completed') return { ok: false, message: 'Esta missão já foi concluída ou não existe.' };
  if (mission.locationId !== locationId) return { ok: false, message: 'O QR Code não corresponde à missão aberta.' };
  mission.status = 'completed';
  mission.completedAt = now;
  player.completedMissions += 1;
  addEvent(state, 'mission-completed', playerId, now, { missionId, locationId });
  return { ok: true, message: 'Leitura confirmada. Missão registrada.' };
}

export function applyMurder(state, actorId, targetId, now = Date.now()) {
  const actor = state.participants?.[actorId];
  const target = state.participants?.[targetId];
  if (state.status !== 'running' || !actor || actor.role !== 'killer' || !actor.alive) return { ok: false, message: 'Ação indisponível para este participante.' };
  if (!target || targetId === actorId || !target.alive || target.detained) return { ok: false, message: 'Este alvo não está elegível para assassinato.' };
  target.alive = false;
  target.detained = false;
  target.lastNotice = 'Você foi eliminado da operação.';
  addEvent(state, 'murder', actorId, now, { targetId });
  return { ok: true, message: 'Ação registrada.' };
}

export function applyArrest(state, actorId, targetId, now = Date.now()) {
  const actor = state.participants?.[actorId];
  const target = state.participants?.[targetId];
  if (state.status !== 'running' || !actor || actor.role !== 'police' || !actor.alive || actor.arrestsRemaining <= 0) return { ok: false, message: 'Você não possui uma prisão disponível agora.' };
  if (!target || targetId === actorId || !target.alive || target.detained) return { ok: false, message: 'Este participante não está elegível para prisão.' };
  actor.arrestsRemaining -= 1;
  target.detained = true;
  target.lastNotice = 'Você está temporariamente detido. Aguarde a reunião.';
  addEvent(state, 'arrest', actorId, now, { targetId });
  openMeeting(state, 'arrest', actorId, targetId, now);
  return { ok: true, message: 'Prisão registrada. Reunião iniciada.' };
}

export function reportBody(state, actorId, now = Date.now()) {
  const actor = state.participants?.[actorId];
  if (state.status !== 'running' || !actor?.alive || actor.detained) return { ok: false, message: 'Você não pode denunciar neste momento.' };
  const hasOpenMeeting = state.meeting && state.meeting.phase !== 'result';
  if (hasOpenMeeting) return { ok: false, message: 'Uma reunião já está em andamento.' };
  addEvent(state, 'body-reported', actorId, now, {});
  openMeeting(state, 'body', actorId, null, now);
  return { ok: true, message: 'Corpo denunciado. Reunião iniciada.' };
}

export function openMeeting(state, type, actorId, targetId = null, now = Date.now()) {
  state.status = 'meeting';
  state.pausedAt = now;
  state.meeting = {
    id: uid('meeting'),
    type,
    actorId,
    targetId,
    phase: 'discussion',
    phaseEndsAt: now + Number(state.config.discussionSeconds) * 1000,
    votes: {},
    createdAt: now,
    result: null
  };
  state.participants = state.participants;
  state.updatedAt = now;
}

export function eligibleVoters(state) {
  const minimum = Number(state.config.minMissionsForVote);
  return Object.values(state.participants).filter((player) => player.alive && !player.detained && player.completedMissions >= minimum);
}

export function eligibleMurderTargets(state, actorId) {
  return Object.values(state.participants).filter((player) => player.id !== actorId && player.alive && !player.detained);
}

export function eligibleArrestTargets(state, actorId) {
  return Object.values(state.participants).filter((player) => player.id !== actorId && player.alive && !player.detained);
}

export function submitVote(state, voterId, choice, now = Date.now()) {
  if (!state.meeting || state.meeting.phase !== 'voting') return { ok: false, message: 'A votação ainda não está aberta.' };
  if (!eligibleVoters(state).some((player) => player.id === voterId)) return { ok: false, message: 'Você não pode votar nesta reunião.' };
  if (state.meeting.votes[voterId]) return { ok: false, message: 'Seu voto já foi registrado.' };
  state.meeting.votes[voterId] = choice;
  addEvent(state, 'vote-cast', voterId, now, { meetingId: state.meeting.id });
  return { ok: true, message: 'Voto secreto registrado.' };
}

export function resolveMeeting(state, now = Date.now()) {
  if (!state.meeting) return { ok: false, message: 'Nenhuma reunião aberta.' };
  const meeting = state.meeting;
  const votes = Object.values(meeting.votes);
  if (meeting.type === 'arrest') {
    const yes = votes.filter((vote) => vote === 'yes').length;
    const no = votes.filter((vote) => vote === 'no').length;
    const abstain = votes.filter((vote) => vote === 'abstain').length;
    const target = state.participants[meeting.targetId];
    if (target && yes > no && yes > abstain) {
      target.alive = false;
      target.detained = false;
      target.lastNotice = 'Sua prisão foi confirmada e você foi eliminado.';
    } else if (target) {
      target.detained = false;
      target.lastNotice = 'Você foi liberado pela votação.';
    }
    meeting.result = { yes, no, abstain, eliminated: Boolean(target && !target.alive) };
  } else {
    const counts = votes.reduce((acc, choice) => {
      if (choice !== 'abstain') acc[choice] = (acc[choice] || 0) + 1;
      return acc;
    }, {});
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const top = sorted[0];
    const second = sorted[1];
    const totalValid = sorted.reduce((sum, [, count]) => sum + count, 0);
    const hasMajority = top && top[1] > totalValid / 2 && (!second || top[1] > second[1]);
    const target = hasMajority ? state.participants[top[0]] : null;
    if (target) {
      target.alive = false;
      target.detained = false;
      target.lastNotice = 'Você foi eliminado pela votação.';
    }
    meeting.result = { counts, totalValid, eliminatedId: target?.id || null };
  }
  meeting.phase = 'result';
  meeting.phaseEndsAt = now + 10000;
  state.updatedAt = now;
  return { ok: true, result: meeting.result };
}

export function closeMeeting(state, now = Date.now()) {
  if (!state.meeting) return false;
  state.meeting = null;
  state.status = 'running';
  state.pausedAt = null;
  state.updatedAt = now;
  return true;
}

export function evaluateVictory(state) {
  const players = Object.values(state.participants || {});
  const livingKillers = players.filter((player) => player.alive && player.role === 'killer').length;
  const livingSurvivors = players.filter((player) => player.alive && player.role !== 'killer').length;
  const survivorMissions = players.filter((player) => player.alive && player.role !== 'killer').reduce((sum, player) => sum + player.completedMissions, 0);
  if (livingKillers === 0) return { winner: 'survivors', reason: 'Todos os assassinos foram eliminados.', survivorMissions };
  if (survivorMissions >= Number(state.config.collectiveGoal)) return { winner: 'survivors', reason: 'A meta coletiva de missões foi atingida.', survivorMissions };
  if (livingKillers >= livingSurvivors) return { winner: 'killers', reason: 'Os assassinos alcançaram a paridade.', survivorMissions };
  if (state.remainingMs <= 0) return { winner: 'killers', reason: 'O tempo terminou antes da meta coletiva.', survivorMissions };
  return { winner: null, reason: null, survivorMissions };
}

export function finishIfNeeded(state, now = Date.now()) {
  tickRoom(state, now);
  const result = evaluateVictory(state);
  if (result.winner) {
    state.winner = result.winner;
    state.status = 'finished';
    state.meeting = null;
    addEvent(state, 'game-finished', state.hostId, now, result);
  }
  return result;
}
